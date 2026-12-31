import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountStatus, AppealStatus, SafetyReportStatus } from '@prisma/client';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { RedisService } from '../infrastructure/redis/redis.service';
import { AbuseRateLimitService } from './abuse-rate-limit.service';

const limitedUserSelect = {
  id: true,
  accountStatus: true,
  suspendedUntil: true,
  createdAt: true,
  profile: { select: { displayName: true, country: true } },
} as const;

@Injectable()
export class ModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly limits: AbuseRateLimitService,
  ) {}

  async overview() {
    const [openReports, pendingAppeals, activeUsers, suspendedUsers, bannedUsers, reportTotals] =
      await Promise.all([
        this.prisma.safetyReport.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
        this.prisma.moderationAppeal.count({ where: { status: 'PENDING' } }),
        this.prisma.user.count({ where: { accountStatus: AccountStatus.ACTIVE } }),
        this.prisma.user.count({ where: { accountStatus: AccountStatus.SUSPENDED } }),
        this.prisma.user.count({ where: { accountStatus: AccountStatus.BANNED } }),
        this.prisma.safetyReport.count(),
      ]);
    return {
      openReports,
      pendingAppeals,
      activeUsers,
      suspendedUsers,
      bannedUsers,
      totalReports: reportTotals,
    };
  }

  async users(search = '', page = 1) {
    const q = search.trim().slice(0, 80);
    const safePage = Math.max(1, Math.min(1000, page));
    const where = q
      ? {
          OR: [
            { id: { contains: q, mode: 'insensitive' as const } },
            { profile: { displayName: { contains: q, mode: 'insensitive' as const } } },
          ],
        }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: limitedUserSelect,
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * 30,
        take: 30,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items: rows.map((user) => ({
        id: user.id,
        displayName: user.profile?.displayName ?? 'Strangers+ member',
        country: user.profile?.country,
        accountStatus: user.accountStatus,
        suspendedUntil: user.suspendedUntil,
        createdAt: user.createdAt,
      })),
      total,
      page: safePage,
    };
  }

  async reports(status?: SafetyReportStatus, page = 1) {
    const safePage = Math.max(1, Math.min(1000, page));
    const where = status ? { status } : {};
    const [rows, total] = await Promise.all([
      this.prisma.safetyReport.findMany({
        where,
        select: {
          id: true,
          reason: true,
          status: true,
          createdAt: true,
          reportedUser: { select: limitedUserSelect },
        },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * 30,
        take: 30,
      }),
      this.prisma.safetyReport.count({ where }),
    ]);
    return {
      items: rows.map((report) => ({
        id: report.id,
        reason: report.reason,
        status: report.status,
        createdAt: report.createdAt,
        reportedUser: report.reportedUser
          ? {
              id: report.reportedUser.id,
              displayName: report.reportedUser.profile?.displayName ?? 'Deleted account',
              country: report.reportedUser.profile?.country,
              accountStatus: report.reportedUser.accountStatus,
            }
          : null,
      })),
      total,
      page: safePage,
    };
  }

  async reportDetail(reportId: string) {
    const report = await this.prisma.safetyReport.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        reason: true,
        description: true,
        status: true,
        resolution: true,
        createdAt: true,
        updatedAt: true,
        reporterId: true,
        reportedUserId: true,
        matchId: true,
        messageId: true,
        voiceCallId: true,
        assignedToId: true,
        reportedUser: { select: limitedUserSelect },
      },
    });
    if (!report) throw new NotFoundException('Report not found.');
    let evidence: { type: string; createdAt?: Date; excerpt?: string } | null = null;
    if (report.messageId && report.matchId) {
      const message = await this.prisma.message.findFirst({
        where: { id: report.messageId, matchId: report.matchId },
        select: { body: true, createdAt: true },
      });
      if (message)
        evidence = {
          type: 'message',
          createdAt: message.createdAt,
          excerpt: message.body.slice(0, 2_000),
        };
    } else if (report.voiceCallId) {
      const call = await this.prisma.voiceCall.findUnique({
        where: { id: report.voiceCallId },
        select: { createdAt: true },
      });
      if (call) evidence = { type: 'voice_call', createdAt: call.createdAt };
    }
    return {
      id: report.id,
      reason: report.reason,
      description: report.description,
      status: report.status,
      resolution: report.resolution,
      createdAt: report.createdAt,
      updatedAt: report.updatedAt,
      reportedUser: report.reportedUser
        ? {
            id: report.reportedUser.id,
            displayName: report.reportedUser.profile?.displayName ?? 'Deleted account',
            country: report.reportedUser.profile?.country,
            accountStatus: report.reportedUser.accountStatus,
          }
        : null,
      evidence,
    };
  }

  async updateReport(
    actorId: string,
    reportId: string,
    status: SafetyReportStatus,
    resolution?: string,
  ) {
    const report = await this.prisma.safetyReport.findUnique({
      where: { id: reportId },
      select: { id: true },
    });
    if (!report) throw new NotFoundException('Report not found.');
    const cleanResolution = resolution?.trim();
    if ((status === 'RESOLVED' || status === 'DISMISSED') && !cleanResolution) {
      throw new BadRequestException('A resolution note is required to close a report.');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.safetyReport.update({
        where: { id: reportId },
        data: {
          status,
          resolution: cleanResolution ?? null,
          assignedToId: actorId,
        },
        select: { id: true, status: true, updatedAt: true },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: 'REPORT_REVIEWED',
          targetType: 'REPORT',
          targetId: reportId,
          details: { status, resolution: cleanResolution ?? null },
        },
      });
      return next;
    });
    return updated;
  }

  async suspend(actorId: string, targetId: string, reason: string, until?: Date) {
    if (targetId === actorId) throw new BadRequestException('You cannot suspend your own account.');
    if (
      until &&
      (until <= new Date() || until.getTime() > Date.now() + 365 * 24 * 60 * 60 * 1_000)
    ) {
      throw new BadRequestException('Suspension end must be within the next 365 days.');
    }
    return this.setAccountStatus(actorId, targetId, AccountStatus.SUSPENDED, reason, until);
  }

  async ban(actorId: string, targetId: string, reason: string) {
    if (targetId === actorId) throw new BadRequestException('You cannot ban your own account.');
    return this.setAccountStatus(actorId, targetId, AccountStatus.BANNED, reason);
  }

  async restore(actorId: string, targetId: string, reason: string) {
    return this.setAccountStatus(actorId, targetId, AccountStatus.ACTIVE, reason);
  }

  private async setAccountStatus(
    actorId: string,
    targetId: string,
    status: AccountStatus,
    rawReason: string,
    suspendedUntil?: Date,
  ) {
    const reason = rawReason.trim();
    if (!reason || reason.length > 500)
      throw new BadRequestException('A 1-500 character moderation reason is required.');
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, role: true, accountStatus: true },
    });
    if (!target) throw new NotFoundException('User not found.');
    const actor = await this.prisma.user.findUnique({
      where: { id: actorId },
      select: { role: true },
    });
    if (actor?.role === 'MODERATOR' && target.role === 'ADMIN') {
      throw new ForbiddenException('Moderators cannot change administrator accounts.');
    }
    if (target.accountStatus === status)
      throw new BadRequestException('The account already has this status.');
    const participant = await this.prisma.matchParticipant.findUnique({
      where: { userId: targetId },
      select: { matchId: true },
    });
    const action =
      status === AccountStatus.SUSPENDED
        ? 'USER_SUSPENDED'
        : status === AccountStatus.BANNED
          ? 'USER_BANNED'
          : 'USER_RESTORED';
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: targetId },
        data: {
          accountStatus: status,
          suspendedUntil: status === AccountStatus.SUSPENDED ? (suspendedUntil ?? null) : null,
        },
        select: limitedUserSelect,
      });
      const audit = await tx.adminAuditLog.create({
        data: {
          actorId,
          action,
          targetType: 'USER',
          targetId,
          details: {
            from: target.accountStatus,
            to: status,
            reason,
            suspendedUntil: suspendedUntil ?? null,
          },
        },
        select: { id: true },
      });
      if (participant) {
        await tx.randomMatch.updateMany({
          where: { id: participant.matchId, status: { in: ['ACTIVE', 'INVITED'] } },
          data: { status: 'CANCELLED' },
        });
        await tx.voiceCall.updateMany({
          where: { matchId: participant.matchId, status: { in: ['RINGING', 'ACCEPTED'] } },
          data: { status: 'ENDED', endedAt: new Date() },
        });
        await tx.matchParticipant.deleteMany({ where: { matchId: participant.matchId } });
      }
      return { updated, auditId: audit.id, matchId: participant?.matchId };
    });
    await this.redis.client.zrem('random-match:queue', targetId);
    await this.redis.publish('account:events', {
      userIds: [targetId],
      event: 'account:restricted',
      payload: { status },
    });
    if (result.matchId) {
      await this.redis.publish('voice-call:events', {
        userIds: [targetId],
        event: 'voice:ended',
        payload: { matchId: result.matchId, reason: 'account_moderated' },
      });
      await this.redis.publish('message:events', {
        userIds: [targetId],
        event: 'conversation:left',
        payload: { matchId: result.matchId, reason: 'account_moderated' },
      });
    }
    return {
      actionId: result.auditId,
      user: {
        id: result.updated.id,
        displayName: result.updated.profile?.displayName ?? 'Strangers+ member',
        accountStatus: result.updated.accountStatus,
        suspendedUntil: result.updated.suspendedUntil,
      },
    };
  }

  async appeals(status?: AppealStatus, page = 1) {
    const safePage = Math.max(1, Math.min(1000, page));
    const where = status ? { status } : {};
    const [items, total] = await Promise.all([
      this.prisma.moderationAppeal.findMany({
        where,
        select: {
          id: true,
          actionRef: true,
          reason: true,
          status: true,
          response: true,
          createdAt: true,
          user: { select: limitedUserSelect },
        },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * 30,
        take: 30,
      }),
      this.prisma.moderationAppeal.count({ where }),
    ]);
    return {
      items: items.map((appeal) => ({
        id: appeal.id,
        actionRef: appeal.actionRef,
        reason: appeal.reason,
        status: appeal.status,
        response: appeal.response,
        createdAt: appeal.createdAt,
        user: appeal.user
          ? {
              id: appeal.user.id,
              displayName: appeal.user.profile?.displayName ?? 'Deleted account',
              accountStatus: appeal.user.accountStatus,
            }
          : null,
      })),
      total,
      page: safePage,
    };
  }

  async decideAppeal(actorId: string, appealId: string, status: AppealStatus, response: string) {
    if (status === AppealStatus.PENDING)
      throw new BadRequestException('Appeal must be accepted or rejected.');
    const cleanResponse = response.trim();
    if (!cleanResponse || cleanResponse.length > 1_000)
      throw new BadRequestException('A 1-1000 character response is required.');
    const appeal = await this.prisma.moderationAppeal.findUnique({ where: { id: appealId } });
    if (!appeal || !appeal.userId) throw new NotFoundException('Appeal not found.');
    if (appeal.status !== AppealStatus.PENDING)
      throw new BadRequestException('Appeal has already been decided.');
    await this.prisma.$transaction(async (tx) => {
      await tx.moderationAppeal.update({
        where: { id: appealId },
        data: { status, response: cleanResponse, reviewerId: actorId },
      });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: 'APPEAL_DECIDED',
          targetType: 'APPEAL',
          targetId: appealId,
          details: { status, response: cleanResponse },
        },
      });
    });
    if (status === AppealStatus.ACCEPTED) {
      const user = await this.prisma.user.findUnique({
        where: { id: appeal.userId },
        select: { accountStatus: true },
      });
      if (user && user.accountStatus !== AccountStatus.ACTIVE) {
        await this.restore(actorId, appeal.userId, `Appeal ${appealId} accepted: ${cleanResponse}`);
      }
    }
    return { appealId, status, response: cleanResponse };
  }

  async analytics() {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1_000);
    const rows = await this.prisma.safetyReport.findMany({
      where: { createdAt: { gte: since } },
      select: { reason: true, status: true, createdAt: true },
    });
    const byReason = new Map<string, number>();
    const byDay = new Map<string, number>();
    for (const row of rows) {
      byReason.set(row.reason, (byReason.get(row.reason) ?? 0) + 1);
      const day = row.createdAt.toISOString().slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + 1);
    }
    const statusCounts = Object.fromEntries(
      await Promise.all(
        Object.values(SafetyReportStatus).map(async (status) => [
          status,
          await this.prisma.safetyReport.count({ where: { status } }),
        ]),
      ),
    );
    return {
      windowDays: 30,
      total: rows.length,
      byReason: [...byReason].map(([reason, count]) => ({ reason, count })),
      byDay: [...byDay]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, count]) => ({ day, count })),
      byStatus: statusCounts,
    };
  }

  async settings() {
    return this.limits.settings();
  }

  async updateSetting(actorId: string, key: string, value: number) {
    const match = key.match(/^rate\.(message|voice_request|report|appeal)\.(limit|windowSeconds)$/);
    if (!match || !Number.isInteger(value))
      throw new BadRequestException('Unsupported moderation setting.');
    const isLimit = match[2] === 'limit';
    const max = isLimit ? 100 : 86_400;
    if (value < 1 || value > max)
      throw new BadRequestException(`Value must be between 1 and ${max}.`);
    const setting = await this.prisma.moderationSetting.upsert({
      where: { key },
      create: { key, value, updatedById: actorId },
      update: { value, updatedById: actorId },
    });
    await this.prisma.adminAuditLog.create({
      data: {
        actorId,
        action: 'MODERATION_SETTING_CHANGED',
        targetType: 'SETTING',
        targetId: key,
        details: { value },
      },
    });
    return { key: setting.key, value: Number(setting.value), updatedAt: setting.updatedAt };
  }

  async audit(page = 1) {
    const safePage = Math.max(1, Math.min(1000, page));
    const [items, total] = await Promise.all([
      this.prisma.adminAuditLog.findMany({
        select: {
          id: true,
          actorId: true,
          action: true,
          targetType: true,
          targetId: true,
          details: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * 50,
        take: 50,
      }),
      this.prisma.adminAuditLog.count(),
    ]);
    return { items, total, page: safePage };
  }
}
