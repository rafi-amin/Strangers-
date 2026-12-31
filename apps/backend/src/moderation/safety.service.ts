import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SafetyReportReason } from '@prisma/client';
import { AbuseRateLimitService } from './abuse-rate-limit.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { RedisService } from '../infrastructure/redis/redis.service';

@Injectable()
export class SafetyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly limits: AbuseRateLimitService,
  ) {}

  async block(userId: string, targetId: string) {
    if (userId === targetId) throw new BadRequestException('You cannot block yourself.');
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('User not found.');
    await this.prisma.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId: userId, blockedId: targetId } },
      create: { blockerId: userId, blockedId: targetId },
      update: {},
    });
    await this.redis.client.zrem('random-match:queue', userId, targetId);
    const participant = await this.prisma.matchParticipant.findUnique({
      where: { userId },
      include: { match: true },
    });
    if (
      participant &&
      participant.match.status === 'ACTIVE' &&
      (participant.match.userOneId === targetId || participant.match.userTwoId === targetId)
    ) {
      await this.prisma.$transaction(async (tx) => {
        await tx.randomMatch.updateMany({
          where: { id: participant.matchId, status: 'ACTIVE' },
          data: { status: 'CANCELLED' },
        });
        await tx.voiceCall.updateMany({
          where: { matchId: participant.matchId, status: { in: ['RINGING', 'ACCEPTED'] } },
          data: { status: 'ENDED', endedAt: new Date() },
        });
        await tx.matchParticipant.deleteMany({ where: { matchId: participant.matchId } });
      });
      await this.redis.publish('voice-call:events', {
        userIds: [userId, targetId],
        event: 'voice:ended',
        payload: { matchId: participant.matchId, reason: 'blocked' },
      });
      await this.redis.publish('message:events', {
        userIds: [userId, targetId],
        event: 'conversation:left',
        payload: { matchId: participant.matchId, reason: 'blocked' },
      });
    }
    return { blocked: true };
  }

  async unblock(userId: string, targetId: string) {
    const result = await this.prisma.userBlock.deleteMany({
      where: { blockerId: userId, blockedId: targetId },
    });
    return { unblocked: result.count > 0 };
  }

  async blocks(userId: string) {
    const rows = await this.prisma.userBlock.findMany({
      where: { blockerId: userId },
      orderBy: { createdAt: 'desc' },
      select: {
        blockedId: true,
        createdAt: true,
        blocked: { select: { profile: { select: { displayName: true } } } },
      },
    });
    return rows.map((row) => ({
      userId: row.blockedId,
      displayName: row.blocked.profile?.displayName ?? 'Strangers+ member',
      blockedAt: row.createdAt,
    }));
  }

  async report(
    reporterId: string,
    input: {
      reportedUserId: string;
      reason: SafetyReportReason;
      description: string;
      matchId?: string;
      messageId?: string;
      voiceCallId?: string;
    },
  ) {
    if (reporterId === input.reportedUserId)
      throw new BadRequestException('You cannot report yourself.');
    const description = input.description.trim();
    if (!description || description.length > 2_000) {
      throw new BadRequestException('Description must contain 1-2000 characters.');
    }
    const target = await this.prisma.user.findUnique({
      where: { id: input.reportedUserId },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('Reported user not found.');
    await this.validateEvidence(reporterId, input);
    await this.limits.consume(reporterId, 'report');
    const report = await this.prisma.safetyReport.create({
      data: {
        reporterId,
        reportedUserId: input.reportedUserId,
        reason: input.reason,
        description,
        matchId: input.matchId ?? null,
        messageId: input.messageId ?? null,
        voiceCallId: input.voiceCallId ?? null,
      },
      select: { id: true, status: true, createdAt: true },
    });
    return report;
  }

  async appeal(userId: string, actionRef: string, rawReason: string) {
    const reason = rawReason.trim();
    if (!reason || reason.length > 2_000) {
      throw new BadRequestException('Appeal reason must contain 1-2000 characters.');
    }
    const action = await this.prisma.adminAuditLog.findFirst({
      where: {
        id: actionRef,
        targetType: 'USER',
        targetId: userId,
        action: { in: ['USER_SUSPENDED', 'USER_BANNED'] },
      },
      select: { id: true },
    });
    if (!action) throw new NotFoundException('That account action cannot be appealed.');
    await this.limits.consume(userId, 'appeal');
    try {
      return await this.prisma.moderationAppeal.create({
        data: { userId, actionRef, reason },
        select: { id: true, status: true, createdAt: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new BadRequestException('An appeal for this action is already open or decided.');
      }
      throw error;
    }
  }

  async myAppeals(userId: string) {
    return this.prisma.moderationAppeal.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        actionRef: true,
        reason: true,
        status: true,
        response: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  private async validateEvidence(
    reporterId: string,
    input: { reportedUserId: string; matchId?: string; messageId?: string; voiceCallId?: string },
  ) {
    if ((input.messageId || input.voiceCallId) && !input.matchId) {
      throw new BadRequestException('Conversation ID is required with evidence.');
    }
    if (!input.matchId) return;
    const membership = await this.prisma.matchParticipant.findUnique({
      where: { userId: reporterId },
      include: { match: true },
    });
    if (
      !membership ||
      membership.matchId !== input.matchId ||
      membership.match.status !== 'ACTIVE' ||
      ![membership.match.userOneId, membership.match.userTwoId].includes(input.reportedUserId)
    ) {
      throw new ForbiddenException('The report must reference a conversation between these users.');
    }
    if (input.messageId) {
      const message = await this.prisma.message.findFirst({
        where: {
          id: input.messageId,
          matchId: input.matchId,
          OR: [
            { senderId: reporterId, recipientId: input.reportedUserId },
            { senderId: input.reportedUserId, recipientId: reporterId },
          ],
        },
        select: { id: true },
      });
      if (!message) throw new NotFoundException('Message evidence not found in this conversation.');
    }
    if (input.voiceCallId) {
      const call = await this.prisma.voiceCall.findFirst({
        where: {
          id: input.voiceCallId,
          matchId: input.matchId,
          OR: [
            { requesterId: reporterId, receiverId: input.reportedUserId },
            { requesterId: input.reportedUserId, receiverId: reporterId },
          ],
        },
        select: { id: true },
      });
      if (!call) throw new NotFoundException('Call evidence not found in this conversation.');
    }
  }
}
