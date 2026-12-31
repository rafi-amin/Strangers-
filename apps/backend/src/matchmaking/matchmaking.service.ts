import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma, RandomMatchStatus } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { RedisService } from '../infrastructure/redis/redis.service';

const QUEUE_KEY = 'random-match:queue';
const QUEUE_TIMEOUT_MS = 120_000;
const EVENT_CHANNEL = 'random-match:events';
const LOCK_RELEASE = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

type QueueUser = Prisma.UserGetPayload<{
  include: { profile: true; matchPreference: true; interests: true };
}>;

@Injectable()
export class MatchmakingService implements OnModuleInit, OnModuleDestroy {
  private expiryTimer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly auth: AuthService,
  ) {}

  onModuleInit(): void {
    this.expiryTimer = setInterval(() => {
      void this.expireInvitations().catch(() => undefined);
      void this.expireQueueEntries().catch(() => undefined);
    }, 5_000);
    this.expiryTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.expiryTimer) clearInterval(this.expiryTimer);
  }

  async joinQueue(userId: string): Promise<Record<string, unknown>> {
    return this.withQueueLock(async () => {
      await this.expireInvitationsUnlocked();
      const timedOut = await this.redis.client.zrangebyscore(
        QUEUE_KEY,
        '-inf',
        Date.now() - QUEUE_TIMEOUT_MS,
      );
      if (timedOut.length > 0) {
        await this.redis.client.zrem(QUEUE_KEY, ...timedOut);
        await this.emitToUsers(timedOut, 'queue:timeout', { timeoutMs: QUEUE_TIMEOUT_MS });
      }
      const user = await this.loadQueueUser(userId);
      if (!user.profile || !this.auth.isAdult(user.profile.birthdate)) {
        throw new BadRequestException('Adult profile setup is required for matchmaking.');
      }
      if (!user.matchPreference) {
        throw new BadRequestException('Set match preferences before joining the queue.');
      }

      const current = await this.prisma.matchParticipant.findUnique({
        where: { userId },
        include: {
          match: {
            include: {
              userOne: { include: { profile: true } },
              userTwo: { include: { profile: true } },
            },
          },
        },
      });
      if (current) return this.serializeMatch(current.match, userId);

      await this.redis.client.set(this.onlineKey(userId), '1', 'EX', 45);
      await this.redis.client.zadd(QUEUE_KEY, 'NX', Date.now(), userId);
      await this.redis.client.expire(QUEUE_KEY, 600);

      const paired = await this.matchFromQueue(user);
      if (paired) return this.serializeMatch(paired, userId);
      return { status: 'QUEUED', queuedAt: await this.redis.client.zscore(QUEUE_KEY, userId) };
    });
  }

  async heartbeat(userId: string): Promise<void> {
    await this.redis.client.set(this.onlineKey(userId), '1', 'EX', 45);
  }

  async cancelQueue(userId: string): Promise<{ cancelled: boolean }> {
    return this.withQueueLock(async () => ({
      cancelled: (await this.redis.client.zrem(QUEUE_KEY, userId)) > 0,
    }));
  }

  async currentMatch(userId: string): Promise<Record<string, unknown> | null> {
    await this.expireInvitations();
    const participant = await this.prisma.matchParticipant.findUnique({
      where: { userId },
      include: {
        match: {
          include: {
            userOne: { include: { profile: true } },
            userTwo: { include: { profile: true } },
          },
        },
      },
    });
    return participant ? this.serializeMatch(participant.match, userId) : null;
  }

  async acceptInvitation(userId: string, matchId: string) {
    return this.withQueueLock(async () => {
      await this.expireInvitationsUnlocked();
      const participant = await this.prisma.matchParticipant.findUnique({
        where: { userId },
        include: { match: true },
      });
      if (!participant || participant.matchId !== matchId) {
        throw new NotFoundException('Invitation not found.');
      }
      const match = participant.match;
      if (match.status === RandomMatchStatus.ACTIVE) {
        return { matchId, status: match.status };
      }
      if (match.status !== RandomMatchStatus.INVITED) {
        throw new ConflictException('This invitation is no longer active.');
      }

      const acceptedAt = new Date();
      const isFirst = match.userOneId === userId;
      const updated = await this.prisma.randomMatch.update({
        where: { id: matchId },
        data: isFirst
          ? { userOneAcceptedAt: match.userOneAcceptedAt ?? acceptedAt }
          : { userTwoAcceptedAt: match.userTwoAcceptedAt ?? acceptedAt },
      });
      const bothAccepted = Boolean(updated.userOneAcceptedAt && updated.userTwoAcceptedAt);
      if (!bothAccepted) {
        await this.emitToUsers([match.userOneId, match.userTwoId], 'match:accepted', {
          matchId,
          userId,
          status: RandomMatchStatus.INVITED,
        });
        return { matchId, status: RandomMatchStatus.INVITED };
      }

      const active = await this.prisma.randomMatch.update({
        where: { id: matchId },
        data: { status: RandomMatchStatus.ACTIVE },
        include: {
          userOne: { include: { profile: true } },
          userTwo: { include: { profile: true } },
        },
      });
      for (const recipientId of [active.userOneId, active.userTwoId]) {
        await this.emitToUsers(
          [recipientId],
          'match:active',
          this.serializeMatch(active, recipientId),
        );
      }
      return this.serializeMatch(active, userId);
    });
  }

  async declineInvitation(userId: string, matchId: string) {
    return this.withQueueLock(async () => {
      const participant = await this.prisma.matchParticipant.findUnique({
        where: { userId },
        include: { match: true },
      });
      if (!participant || participant.matchId !== matchId) {
        throw new NotFoundException('Invitation not found.');
      }
      if (participant.match.status !== RandomMatchStatus.INVITED) {
        throw new ConflictException('Only a pending invitation can be declined.');
      }
      await this.releaseMatch(matchId, RandomMatchStatus.DECLINED);
      await this.emitToUsers(
        [participant.match.userOneId, participant.match.userTwoId],
        'match:declined',
        { matchId },
      );
      return { matchId, status: RandomMatchStatus.DECLINED };
    });
  }

  async finishMatch(userId: string, matchId: string) {
    return this.withQueueLock(async () => {
      const participant = await this.prisma.matchParticipant.findUnique({
        where: { userId },
        include: { match: true },
      });
      if (!participant || participant.matchId !== matchId) {
        throw new NotFoundException('Active match not found.');
      }
      if (participant.match.status !== RandomMatchStatus.ACTIVE) {
        throw new ConflictException('Match is not active.');
      }
      await this.releaseMatch(matchId, RandomMatchStatus.COMPLETED);
      await this.emitToUsers(
        [participant.match.userOneId, participant.match.userTwoId],
        'match:ended',
        { matchId },
      );
      return { matchId, status: RandomMatchStatus.COMPLETED };
    });
  }

  async expireInvitations(): Promise<number> {
    return this.withQueueLock(() => this.expireInvitationsUnlocked());
  }

  private async expireQueueEntries(): Promise<number> {
    return this.withQueueLock(async () => {
      const timedOut = await this.redis.client.zrangebyscore(
        QUEUE_KEY,
        '-inf',
        Date.now() - QUEUE_TIMEOUT_MS,
      );
      if (timedOut.length === 0) return 0;
      await this.redis.client.zrem(QUEUE_KEY, ...timedOut);
      await this.emitToUsers(timedOut, 'queue:timeout', { timeoutMs: QUEUE_TIMEOUT_MS });
      return timedOut.length;
    });
  }

  private async expireInvitationsUnlocked(): Promise<number> {
    const expired = await this.prisma.randomMatch.findMany({
      where: {
        status: RandomMatchStatus.INVITED,
        invitationExpiresAt: { lte: new Date() },
      },
      select: { id: true, userOneId: true, userTwoId: true },
      take: 100,
    });
    for (const match of expired) {
      await this.releaseMatch(match.id, RandomMatchStatus.EXPIRED);
      await this.emitToUsers([match.userOneId, match.userTwoId], 'match:expired', {
        matchId: match.id,
      });
    }
    return expired.length;
  }

  private async matchFromQueue(user: QueueUser) {
    const queuedIds = await this.redis.client.zrange(QUEUE_KEY, 0, -1);
    const ids = queuedIds.filter((id) => id !== user.id);
    if (ids.length === 0) return null;

    const candidates = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      include: { profile: true, matchPreference: true, interests: true },
    });
    const scored = candidates
      .filter((candidate) => this.compatibility(user, candidate).compatible)
      .sort((a, b) => {
        const sharedA = this.compatibility(user, a).sharedInterestCount;
        const sharedB = this.compatibility(user, b).sharedInterestCount;
        return sharedB - sharedA || ids.indexOf(a.id) - ids.indexOf(b.id);
      });

    for (const candidate of scored) {
      const blocked = await this.prisma.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: user.id, blockedId: candidate.id },
            { blockerId: candidate.id, blockedId: user.id },
          ],
        },
        select: { blockerId: true },
      });
      if (blocked) {
        await this.redis.client.zrem(QUEUE_KEY, candidate.id);
        continue;
      }
      const online = await this.redis.client.exists(this.onlineKey(candidate.id));
      if (!online) {
        await this.redis.client.zrem(QUEUE_KEY, candidate.id);
        continue;
      }
      if (await this.prisma.matchParticipant.findUnique({ where: { userId: candidate.id } })) {
        await this.redis.client.zrem(QUEUE_KEY, candidate.id);
        continue;
      }
      const sharedInterests = this.sharedInterests(user, candidate);
      const invitationExpiresAt = new Date(Date.now() + 30_000);
      try {
        const match = await this.prisma.$transaction(async (tx) => {
          const created = await tx.randomMatch.create({
            data: {
              userOneId: user.id,
              userTwoId: candidate.id,
              invitationExpiresAt,
            },
            include: {
              userOne: { include: { profile: true } },
              userTwo: { include: { profile: true } },
            },
          });
          await tx.matchParticipant.createMany({
            data: [
              { userId: user.id, matchId: created.id },
              { userId: candidate.id, matchId: created.id },
            ],
          });
          return created;
        });
        await this.redis.client.zrem(QUEUE_KEY, user.id, candidate.id);
        for (const recipientId of [user.id, candidate.id]) {
          await this.emitToUsers([recipientId], 'match:invitation', {
            matchId: match.id,
            status: match.status,
            invitationExpiresAt,
            sharedInterests,
            otherUser: this.otherUser(match, recipientId),
          });
        }
        return match;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          await this.redis.client.zrem(QUEUE_KEY, candidate.id);
          continue;
        }
        throw error;
      }
    }
    return null;
  }

  private compatibility(a: QueueUser, b: QueueUser) {
    if (!a.profile || !b.profile || !a.matchPreference || !b.matchPreference) {
      return { compatible: false, sharedInterestCount: 0 };
    }
    const ageA = this.age(a.profile.birthdate);
    const ageB = this.age(b.profile.birthdate);
    const sharedInterestCount = this.sharedInterests(a, b).length;
    const prefA = a.matchPreference;
    const prefB = b.matchPreference;
    const compatible =
      a.profile.language === b.profile.language &&
      (!prefA.preferredCountry || prefA.preferredCountry === b.profile.country) &&
      (!prefB.preferredCountry || prefB.preferredCountry === a.profile.country) &&
      ageB >= prefA.minAge &&
      ageB <= prefA.maxAge &&
      ageA >= prefB.minAge &&
      ageA <= prefB.maxAge &&
      (prefA.preferredGender.length === 0 || prefA.preferredGender.includes(b.profile.gender)) &&
      (prefB.preferredGender.length === 0 || prefB.preferredGender.includes(a.profile.gender)) &&
      (!(prefA.voiceOnly || prefB.voiceOnly) || (prefA.voiceAvailable && prefB.voiceAvailable)) &&
      sharedInterestCount > 0;
    return { compatible, sharedInterestCount };
  }

  private sharedInterests(a: QueueUser, b: QueueUser): string[] {
    const bIds = new Set(b.interests.map((item) => item.interestId));
    return a.interests.filter((item) => bIds.has(item.interestId)).map((item) => item.interestId);
  }

  private age(birthdate: Date): number {
    const now = new Date();
    let age = now.getUTCFullYear() - birthdate.getUTCFullYear();
    if (
      now.getUTCMonth() < birthdate.getUTCMonth() ||
      (now.getUTCMonth() === birthdate.getUTCMonth() && now.getUTCDate() < birthdate.getUTCDate())
    )
      age -= 1;
    return age;
  }

  private async loadQueueUser(userId: string): Promise<QueueUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true, matchPreference: true, interests: true },
    });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  private async releaseMatch(matchId: string, status: RandomMatchStatus) {
    const matchUsers = await this.prisma.randomMatch.findUnique({
      where: { id: matchId },
      select: { userOneId: true, userTwoId: true },
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.randomMatch.updateMany({
        where: {
          id: matchId,
          status: { in: [RandomMatchStatus.INVITED, RandomMatchStatus.ACTIVE] },
        },
        data: { status },
      });
      await tx.matchParticipant.deleteMany({ where: { matchId } });
      await tx.voiceCall.updateMany({
        where: { matchId, status: { in: ['RINGING', 'ACCEPTED'] } },
        data: { status: 'ENDED', endedAt: new Date() },
      });
    });
    if (matchUsers) {
      await this.redis.publish('voice-call:events', {
        userIds: [matchUsers.userOneId, matchUsers.userTwoId],
        event: 'voice:ended',
        payload: { matchId, reason: 'conversation_ended' },
      });
    }
  }

  async blockUser(userId: string, blockedId: string) {
    if (userId === blockedId) {
      throw new BadRequestException('You cannot block yourself.');
    }
    await this.prisma.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId: userId, blockedId } },
      create: { blockerId: userId, blockedId },
      update: {},
    });
    await this.withQueueLock(async () => {
      await this.redis.client.zrem(QUEUE_KEY, userId, blockedId);
      const participant = await this.prisma.matchParticipant.findUnique({
        where: { userId },
        include: { match: true },
      });
      const reciprocal =
        participant?.match.userOneId === blockedId || participant?.match.userTwoId === blockedId
          ? participant
          : await this.prisma.matchParticipant.findUnique({
              where: { userId: blockedId },
              include: { match: true },
            });
      if (
        reciprocal &&
        (reciprocal.match.userOneId === userId || reciprocal.match.userTwoId === userId)
      ) {
        await this.releaseMatch(reciprocal.matchId, RandomMatchStatus.CANCELLED);
        await this.emitToUsers([userId, blockedId], 'match:ended', {
          matchId: reciprocal.matchId,
          reason: 'blocked',
        });
      }
    });
    return { blocked: true };
  }

  private async emitToUsers(userIds: string[], event: string, payload: unknown) {
    await this.redis.publish(EVENT_CHANNEL, { userIds, event, payload });
  }

  private otherUser(match: any, userId: string) {
    const other = match.userOneId === userId ? match.userTwo : match.userOne;
    return {
      id: other.id,
      displayName: other.profile?.displayName ?? 'Strangers+ member',
      country: other.profile?.country,
    };
  }

  private serializeMatch(match: any, userId: string) {
    return {
      matchId: match.id,
      status: match.status,
      invitationExpiresAt: match.invitationExpiresAt,
      createdAt: match.createdAt,
      otherUser: match.userOne && match.userTwo ? this.otherUser(match, userId) : undefined,
    };
  }

  private onlineKey(userId: string) {
    return `random-match:online:${userId}`;
  }

  private async withQueueLock<T>(work: () => Promise<T>): Promise<T> {
    const key = 'lock:random-match:queue';
    const token = randomUUID();
    let acquired = false;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      acquired = (await this.redis.client.set(key, token, 'PX', 10_000, 'NX')) === 'OK';
      if (acquired) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    if (!acquired) {
      throw new ServiceUnavailableException('Matchmaking is busy. Please retry.');
    }
    try {
      return await work();
    } finally {
      await this.redis.client.eval(LOCK_RELEASE, 1, key, token);
    }
  }
}
