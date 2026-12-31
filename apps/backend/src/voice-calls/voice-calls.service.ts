import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, VoiceCallStatus } from '@prisma/client';
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { RedisService } from '../infrastructure/redis/redis.service';
import { AbuseRateLimitService } from '../moderation/abuse-rate-limit.service';
import { SafetyService } from '../moderation/safety.service';

const EVENT_CHANNEL = 'voice-call:events';
const INVITE_MS = 30_000;
const TOKEN_TTL_SECONDS = 90;
const LOCK_RELEASE = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

@Injectable()
export class VoiceCallsService implements OnModuleInit, OnModuleDestroy {
  private expiryTimer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
    private readonly limits: AbuseRateLimitService,
    private readonly safety: SafetyService,
  ) {}

  onModuleInit() {
    this.expiryTimer = setInterval(
      () => void this.expireInvitations().catch(() => undefined),
      3_000,
    );
    this.expiryTimer.unref();
  }

  onModuleDestroy() {
    if (this.expiryTimer) clearInterval(this.expiryTimer);
  }

  async pendingFor(userId: string) {
    const calls = await this.prisma.voiceCall.findMany({
      where: {
        receiverId: userId,
        status: VoiceCallStatus.RINGING,
        expiresAt: { gt: new Date() },
        match: { status: 'ACTIVE' },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return calls.map((call) => this.publicCall(call));
  }

  async request(userId: string, matchId: string) {
    this.liveKitConfig();
    return this.withLock(matchId, async () => {
      const receiverId = await this.assertMatchMember(userId, matchId);
      await this.limits.consume(userId, 'voice_request');
      const stale = await this.prisma.voiceCall.findMany({
        where: {
          matchId,
          status: VoiceCallStatus.RINGING,
          expiresAt: { lte: new Date() },
        },
        take: 10,
      });
      for (const expiredCall of stale) {
        const expired = await this.prisma.voiceCall.updateMany({
          where: {
            id: expiredCall.id,
            status: VoiceCallStatus.RINGING,
            expiresAt: { lte: new Date() },
          },
          data: { status: VoiceCallStatus.EXPIRED, endedAt: new Date() },
        });
        if (expired.count === 1) {
          await this.emit([expiredCall.requesterId, expiredCall.receiverId], 'voice:expired', {
            callId: expiredCall.id,
          });
        }
      }
      const current = await this.prisma.voiceCall.findFirst({
        where: {
          matchId,
          OR: [
            { status: VoiceCallStatus.ACCEPTED },
            { status: VoiceCallStatus.RINGING, expiresAt: { gt: new Date() } },
          ],
        },
        orderBy: { createdAt: 'desc' },
      });
      if (current) {
        if (current.requesterId === userId) {
          return this.publicCall(current);
        }
        throw new ConflictException('A call is already in progress for this conversation.');
      }
      let call;
      try {
        call = await this.prisma.voiceCall.create({
          data: {
            matchId,
            requesterId: userId,
            receiverId,
            roomName: `sp-voice-${randomUUID()}`,
            status: VoiceCallStatus.RINGING,
            expiresAt: new Date(Date.now() + INVITE_MS),
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('A call is already in progress for this conversation.');
        }
        throw error;
      }
      await this.emit([receiverId], 'voice:incoming', this.publicCall(call));
      await this.emit([userId], 'voice:outgoing', this.publicCall(call));
      return this.publicCall(call);
    });
  }

  async accept(userId: string, callId: string) {
    const call = await this.findCall(callId);
    return this.withLock(call.matchId, async () => {
      await this.assertMatchMember(userId, call.matchId);
      const current = await this.findCall(callId);
      if (current.receiverId !== userId)
        throw new ForbiddenException('Only the invited person can accept.');
      if (current.status === VoiceCallStatus.ACCEPTED) return this.publicCall(current);
      if (current.status !== VoiceCallStatus.RINGING || current.expiresAt <= new Date()) {
        throw new ConflictException('This call request has expired or ended.');
      }
      const acceptedAt = new Date();
      const transitioned = await this.prisma.voiceCall.updateMany({
        where: { id: callId, status: VoiceCallStatus.RINGING, expiresAt: { gt: acceptedAt } },
        data: { status: VoiceCallStatus.ACCEPTED, acceptedAt },
      });
      if (transitioned.count !== 1)
        throw new ConflictException('This call request has expired or ended.');
      const accepted = await this.findCall(callId);
      await this.emit(
        [accepted.requesterId, accepted.receiverId],
        'voice:accepted',
        this.publicCall(accepted),
      );
      return this.publicCall(accepted);
    });
  }

  async reject(userId: string, callId: string) {
    return this.closeCall(userId, callId, VoiceCallStatus.REJECTED);
  }

  async end(userId: string, callId: string) {
    return this.closeCall(userId, callId, VoiceCallStatus.ENDED);
  }

  async credentials(userId: string, callId: string) {
    const call = await this.findCall(callId);
    const otherUserId = await this.assertMatchMember(userId, call.matchId);
    if (call.requesterId !== userId && call.receiverId !== userId) {
      throw new ForbiddenException('You are not a participant in this call.');
    }
    if (call.status !== VoiceCallStatus.ACCEPTED || call.endedAt) {
      throw new ConflictException('The call is not active.');
    }
    if (otherUserId !== (call.requesterId === userId ? call.receiverId : call.requesterId)) {
      throw new ForbiddenException('Call participants no longer match the conversation.');
    }
    const { apiKey, apiSecret, url } = this.liveKitConfig();
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { displayName: true },
    });
    const token = new AccessToken(apiKey, apiSecret, {
      identity: userId,
      name: profile?.displayName ?? 'Strangers+ member',
      ttl: TOKEN_TTL_SECONDS,
    });
    token.addGrant({
      roomJoin: true,
      room: call.roomName,
      canPublishSources: [TrackSource.MICROPHONE],
      canSubscribe: true,
      canPublishData: false,
    });
    return {
      callId,
      roomName: call.roomName,
      url,
      token: await token.toJwt(),
      expiresInSeconds: TOKEN_TTL_SECONDS,
    };
  }

  async report(userId: string, callId: string, reason: string, rawDescription: string) {
    const call = await this.findCall(callId);
    await this.assertMatchMember(userId, call.matchId);
    if (call.requesterId !== userId && call.receiverId !== userId) {
      throw new ForbiddenException('You are not a participant in this call.');
    }
    const description = rawDescription.trim();
    if (!description || description.length > 2_000) {
      throw new BadRequestException('Report description must contain 1-2000 characters.');
    }
    const reportedUserId = call.requesterId === userId ? call.receiverId : call.requesterId;
    const result = await this.safety.report(userId, {
      reportedUserId,
      reason: reason as
        'SPAM' | 'HARASSMENT' | 'THREATS' | 'SEXUAL_CONTENT' | 'SCAM' | 'UNDERAGE' | 'OTHER',
      description,
      matchId: call.matchId,
      voiceCallId: callId,
    });
    return { reported: true, reportId: result.id };
  }

  async block(userId: string, callId: string) {
    const call = await this.findCall(callId);
    return this.withLock(call.matchId, async () => {
      const otherUserId = await this.assertMatchMember(userId, call.matchId);
      if (call.requesterId !== userId && call.receiverId !== userId) {
        throw new ForbiddenException('You are not a participant in this call.');
      }
      await this.prisma.$transaction(async (tx) => {
        await tx.userBlock.upsert({
          where: { blockerId_blockedId: { blockerId: userId, blockedId: otherUserId } },
          create: { blockerId: userId, blockedId: otherUserId },
          update: {},
        });
        await tx.randomMatch.updateMany({
          where: { id: call.matchId, status: 'ACTIVE' },
          data: { status: 'CANCELLED' },
        });
        await tx.voiceCall.updateMany({
          where: {
            matchId: call.matchId,
            status: { in: [VoiceCallStatus.RINGING, VoiceCallStatus.ACCEPTED] },
          },
          data: { status: VoiceCallStatus.ENDED, endedAt: new Date() },
        });
        await tx.matchParticipant.deleteMany({ where: { matchId: call.matchId } });
      });
      await this.closeLiveKitRoom(call.roomName);
      await this.emit([userId, otherUserId], 'voice:ended', { callId, reason: 'blocked' });
      return { blocked: true };
    });
  }

  async expireInvitations() {
    const expired = await this.prisma.voiceCall.findMany({
      where: { status: VoiceCallStatus.RINGING, expiresAt: { lte: new Date() } },
      take: 100,
    });
    for (const call of expired) {
      await this.prisma.voiceCall.updateMany({
        where: { id: call.id, status: VoiceCallStatus.RINGING, expiresAt: { lte: new Date() } },
        data: { status: VoiceCallStatus.EXPIRED, endedAt: new Date() },
      });
      await this.emit([call.requesterId, call.receiverId], 'voice:expired', { callId: call.id });
    }
    return expired.length;
  }

  async endForMatch(tx: any, matchId: string) {
    return tx.voiceCall.updateMany({
      where: { matchId, status: { in: [VoiceCallStatus.RINGING, VoiceCallStatus.ACCEPTED] } },
      data: { status: VoiceCallStatus.ENDED, endedAt: new Date() },
    });
  }

  private async closeCall(userId: string, callId: string, status: VoiceCallStatus) {
    const call = await this.findCall(callId);
    return this.withLock(call.matchId, async () => {
      await this.assertMatchMember(userId, call.matchId);
      const current = await this.findCall(callId);
      if (current.requesterId !== userId && current.receiverId !== userId) {
        throw new ForbiddenException('You are not a participant in this call.');
      }
      const allowed =
        status === VoiceCallStatus.REJECTED
          ? current.receiverId === userId && current.status === VoiceCallStatus.RINGING
          : current.status === VoiceCallStatus.RINGING ||
            current.status === VoiceCallStatus.ACCEPTED;
      if (!allowed) throw new ConflictException('This call can no longer be changed.');
      const transitioned = await this.prisma.voiceCall.updateMany({
        where: {
          id: callId,
          status:
            status === VoiceCallStatus.REJECTED
              ? VoiceCallStatus.RINGING
              : { in: [VoiceCallStatus.RINGING, VoiceCallStatus.ACCEPTED] },
        },
        data: { status, endedAt: new Date() },
      });
      if (transitioned.count !== 1)
        throw new ConflictException('This call can no longer be changed.');
      const updated = await this.findCall(callId);
      await this.closeLiveKitRoom(updated.roomName);
      await this.emit(
        [updated.requesterId, updated.receiverId],
        status === VoiceCallStatus.REJECTED ? 'voice:rejected' : 'voice:ended',
        { callId, status },
      );
      return this.publicCall(updated);
    });
  }

  private async assertMatchMember(userId: string, matchId: string) {
    const participant = await this.prisma.matchParticipant.findUnique({
      where: { userId },
      include: { match: true },
    });
    if (!participant || participant.matchId !== matchId || participant.match.status !== 'ACTIVE') {
      throw new ForbiddenException('An active matched conversation is required.');
    }
    if (participant.match.userOneId !== userId && participant.match.userTwoId !== userId) {
      throw new ForbiddenException('You are not a participant in this conversation.');
    }
    return participant.match.userOneId === userId
      ? participant.match.userTwoId
      : participant.match.userOneId;
  }

  private async findCall(callId: string) {
    const call = await this.prisma.voiceCall.findUnique({ where: { id: callId } });
    if (!call) throw new NotFoundException('Voice call not found.');
    return call;
  }

  private publicCall(call: any) {
    return {
      callId: call.id,
      matchId: call.matchId,
      requesterId: call.requesterId,
      receiverId: call.receiverId,
      status: call.status,
      expiresAt: call.expiresAt,
      acceptedAt: call.acceptedAt,
      createdAt: call.createdAt,
    };
  }

  private async closeLiveKitRoom(roomName: string) {
    const { apiKey, apiSecret, url } = this.liveKitConfig();
    const host = url.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');
    try {
      await new RoomServiceClient(host, apiKey, apiSecret).deleteRoom(roomName);
    } catch {
      // Leave/end state is durable; the short-lived token limits access if LiveKit is unavailable.
    }
  }

  private liveKitConfig() {
    const url = this.config.get<string>('LIVEKIT_URL') ?? '';
    const apiKey = this.config.get<string>('LIVEKIT_API_KEY') ?? '';
    const apiSecret = this.config.get<string>('LIVEKIT_API_SECRET') ?? '';
    if (!url || !apiKey || !apiSecret) {
      throw new ServiceUnavailableException('Voice calling is temporarily unavailable.');
    }
    try {
      const protocol = new URL(url).protocol;
      const isSecure = protocol === 'wss:';
      const isLocalDevelopment =
        this.config.get<string>('NODE_ENV') !== 'production' && protocol === 'ws:';
      if (!isSecure && !isLocalDevelopment) throw new Error('Invalid LiveKit transport.');
    } catch {
      throw new ServiceUnavailableException('Voice calling requires a valid secure LiveKit URL.');
    }
    return { url, apiKey, apiSecret };
  }

  private emit(userIds: string[], event: string, payload: unknown) {
    return this.redis.publish(EVENT_CHANNEL, { userIds, event, payload });
  }

  private async withLock<T>(matchId: string, work: () => Promise<T>): Promise<T> {
    const key = `lock:voice-call:${matchId}`;
    const token = randomUUID();
    let acquired = false;
    for (let i = 0; i < 30; i += 1) {
      acquired = (await this.redis.client.set(key, token, 'PX', 10_000, 'NX')) === 'OK';
      if (acquired) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    if (!acquired) throw new ServiceUnavailableException('Call state is busy. Please retry.');
    try {
      return await work();
    } finally {
      await this.redis.client.eval(LOCK_RELEASE, 1, key, token);
    }
  }
}
