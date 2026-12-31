import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, RandomMatchStatus } from '@prisma/client';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { RedisService } from '../infrastructure/redis/redis.service';
import { AbuseRateLimitService } from '../moderation/abuse-rate-limit.service';
import { SafetyService } from '../moderation/safety.service';

const MESSAGE_LIMIT = 2_000;
const PAGE_SIZE = 30;
const RETENTION_DAYS = 90;
const EVENT_CHANNEL = 'message:events';

@Injectable()
export class MessagingService implements OnModuleInit, OnModuleDestroy {
  private retentionTimer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly limits: AbuseRateLimitService,
    private readonly safety: SafetyService,
  ) {}

  onModuleInit(): void {
    this.retentionTimer = setInterval(
      () => {
        void this.deleteExpiredMessages().catch(() => undefined);
      },
      60 * 60 * 1_000,
    );
    this.retentionTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.retentionTimer) clearInterval(this.retentionTimer);
  }

  async activeConversationIds(userId: string): Promise<string[]> {
    const memberships = await this.prisma.matchParticipant.findMany({
      where: { userId, match: { status: RandomMatchStatus.ACTIVE } },
      select: { matchId: true },
    });
    return memberships.map(({ matchId }) => matchId);
  }

  async join(userId: string, matchId: string): Promise<{ matchId: string }> {
    await this.assertMembership(userId, matchId);
    return { matchId };
  }

  async sendMessage(userId: string, matchId: string, clientMessageId: string, rawBody: string) {
    const body = rawBody.trim();
    if (!body || body.length > MESSAGE_LIMIT) {
      throw new BadRequestException(`Message must contain 1-${MESSAGE_LIMIT} characters.`);
    }
    if (!clientMessageId || clientMessageId.length > 100) {
      throw new BadRequestException('A valid client message ID is required.');
    }
    const { recipientId } = await this.assertMembership(userId, matchId);
    const unique = {
      matchId_senderId_clientMessageId: { matchId, senderId: userId, clientMessageId },
    };
    const existing = await this.prisma.message.findUnique({ where: unique });
    if (existing) return { message: existing, duplicate: true };
    await this.limits.consume(userId, 'message');
    try {
      const message = await this.prisma.message.create({
        data: {
          matchId,
          senderId: userId,
          recipientId,
          clientMessageId,
          body,
          expiresAt: new Date(Date.now() + RETENTION_DAYS * 24 * 60 * 60 * 1_000),
        },
      });
      await this.emit([recipientId], 'message:new', message);
      return { message: { ...message, isMine: true }, duplicate: false };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const raced = await this.prisma.message.findUnique({ where: unique });
        if (raced) return { message: raced, duplicate: true };
      }
      throw error;
    }
  }

  async history(userId: string, matchId: string, beforeId?: string) {
    await this.assertMembership(userId, matchId);
    let before: { createdAt: Date; id: string } | undefined;
    if (beforeId) {
      before =
        (await this.prisma.message.findFirst({
          where: { id: beforeId, matchId },
          select: { id: true, createdAt: true },
        })) ?? undefined;
      if (!before) throw new BadRequestException('Invalid message cursor.');
    }
    const rows = await this.prisma.message.findMany({
      where: {
        matchId,
        expiresAt: { gt: new Date() },
        ...(before && {
          OR: [
            { createdAt: { lt: before.createdAt } },
            { createdAt: before.createdAt, id: { lt: before.id } },
          ],
        }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE_SIZE + 1,
    });
    const hasMore = rows.length > PAGE_SIZE;
    const messages = rows.slice(0, PAGE_SIZE).reverse();
    return {
      messages: messages.map((message) => ({ ...message, isMine: message.senderId === userId })),
      hasMore,
      nextCursor: hasMore ? rows[PAGE_SIZE - 1]?.id : null,
    };
  }

  async acknowledgeDelivered(userId: string, matchId: string, ids: string[]) {
    await this.assertMembership(userId, matchId);
    const uniqueIds = [...new Set(ids)].slice(0, 100);
    const updated = await this.prisma.message.updateMany({
      where: { id: { in: uniqueIds }, matchId, recipientId: userId, deliveredAt: null },
      data: { deliveredAt: new Date() },
    });
    const messages = await this.prisma.message.findMany({
      where: { id: { in: uniqueIds }, matchId, recipientId: userId },
      select: { id: true, senderId: true, deliveredAt: true },
    });
    for (const message of messages) await this.emit([message.senderId], 'message:status', message);
    return { acknowledged: updated.count };
  }

  async markRead(userId: string, matchId: string, throughId?: string) {
    await this.assertMembership(userId, matchId);
    let through: { createdAt: Date; id: string } | undefined;
    if (throughId) {
      through =
        (await this.prisma.message.findFirst({
          where: { id: throughId, matchId, recipientId: userId },
          select: { id: true, createdAt: true },
        })) ?? undefined;
      if (!through) throw new BadRequestException('Invalid read cursor.');
    }
    const where = {
      matchId,
      recipientId: userId,
      readAt: null,
      ...(through && {
        OR: [
          { createdAt: { lt: through.createdAt } },
          { createdAt: through.createdAt, id: { lte: through.id } },
        ],
      }),
    };
    const toRead = await this.prisma.message.findMany({
      where,
      select: { id: true },
    });
    const updated = await this.prisma.message.updateMany({
      where,
      data: { readAt: new Date(), deliveredAt: new Date() },
    });
    const participant = await this.assertMembership(userId, matchId);
    await this.emit([participant.recipientId], 'message:read', {
      matchId,
      readerId: userId,
      throughId: throughId ?? null,
      messageIds: toRead.map(({ id }) => id),
    });
    return { read: updated.count };
  }

  async typing(userId: string, matchId: string, isTyping: boolean) {
    const { recipientId } = await this.assertMembership(userId, matchId);
    await this.emit([recipientId], 'conversation:typing', {
      matchId,
      userId,
      isTyping,
      at: new Date().toISOString(),
    });
    return { ok: true };
  }

  async leave(userId: string, matchId: string) {
    const { recipientId } = await this.assertMembership(userId, matchId);
    await this.prisma.$transaction(async (tx) => {
      await tx.randomMatch.updateMany({
        where: { id: matchId, status: RandomMatchStatus.ACTIVE },
        data: { status: RandomMatchStatus.COMPLETED },
      });
      await tx.matchParticipant.deleteMany({ where: { matchId } });
      await tx.voiceCall.updateMany({
        where: { matchId, status: { in: ['RINGING', 'ACCEPTED'] } },
        data: { status: 'ENDED', endedAt: new Date() },
      });
    });
    await this.redis.publish('voice-call:events', {
      userIds: [userId, recipientId],
      event: 'voice:ended',
      payload: { matchId, reason: 'conversation_ended' },
    });
    await this.emit([userId, recipientId], 'conversation:left', { matchId, userId });
    return { left: true };
  }

  async block(userId: string, matchId: string) {
    const { recipientId } = await this.assertMembership(userId, matchId);
    return this.safety.block(userId, recipientId);
  }

  async report(
    userId: string,
    matchId: string,
    reason: string,
    description: string,
    messageId?: string,
  ) {
    const { recipientId } = await this.assertMembership(userId, matchId);
    const cleanDescription = description.trim();
    if (!cleanDescription || cleanDescription.length > 2_000) {
      throw new BadRequestException('Report description must contain 1-2000 characters.');
    }
    const report = await this.safety.report(userId, {
      reportedUserId: recipientId,
      reason: reason as
        'SPAM' | 'HARASSMENT' | 'THREATS' | 'SEXUAL_CONTENT' | 'SCAM' | 'UNDERAGE' | 'OTHER',
      description: cleanDescription,
      matchId,
      ...(messageId ? { messageId } : {}),
    });
    return { reported: true, reportId: report.id };
  }

  async deleteExpiredMessages() {
    return this.prisma.message.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  }

  private async assertMembership(userId: string, matchId: string) {
    const participant = await this.prisma.matchParticipant.findUnique({
      where: { userId },
      include: { match: true },
    });
    if (!participant || participant.matchId !== matchId) {
      throw new ForbiddenException('You are not a member of this conversation.');
    }
    if (participant.match.status !== RandomMatchStatus.ACTIVE) {
      throw new ForbiddenException('This conversation is no longer active.');
    }
    if (participant.match.userOneId !== userId && participant.match.userTwoId !== userId) {
      throw new ForbiddenException('You are not a member of this conversation.');
    }
    const recipientId =
      participant.match.userOneId === userId
        ? participant.match.userTwoId
        : participant.match.userOneId;
    return { recipientId };
  }

  private emit(userIds: string[], event: string, payload: unknown) {
    return this.redis.publish(EVENT_CHANNEL, { userIds, event, payload });
  }
}
