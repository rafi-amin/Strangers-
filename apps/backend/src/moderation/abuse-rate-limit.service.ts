import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { RedisService } from '../infrastructure/redis/redis.service';

export type AbuseAction = 'message' | 'voice_request' | 'report' | 'appeal';

const defaults: Record<AbuseAction, { limit: number; windowSeconds: number }> = {
  message: { limit: 8, windowSeconds: 10 },
  voice_request: { limit: 5, windowSeconds: 60 },
  report: { limit: 5, windowSeconds: 60 * 60 },
  appeal: { limit: 3, windowSeconds: 24 * 60 * 60 },
};

@Injectable()
export class AbuseRateLimitService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async consume(userId: string, action: AbuseAction) {
    const fallback = defaults[action];
    const rows = await this.prisma.moderationSetting.findMany({
      where: { key: { in: [`rate.${action}.limit`, `rate.${action}.windowSeconds`] } },
      select: { key: true, value: true },
    });
    const configured = new Map(rows.map((row) => [row.key, Number(row.value)]));
    const limit = Math.max(
      1,
      Math.min(100, configured.get(`rate.${action}.limit`) || fallback.limit),
    );
    const windowSeconds = Math.max(
      1,
      Math.min(86_400, configured.get(`rate.${action}.windowSeconds`) || fallback.windowSeconds),
    );
    const key = `moderation:rate:${action}:${userId}`;
    const count = await this.redis.client.incr(key);
    if (count === 1) await this.redis.client.expire(key, windowSeconds);
    if (count > limit) {
      throw new HttpException(
        'You have reached this action limit. Try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async settings() {
    const rows = await this.prisma.moderationSetting.findMany({
      where: {
        key: {
          in: Object.keys(defaults).flatMap((key) => [
            `rate.${key}.limit`,
            `rate.${key}.windowSeconds`,
          ]),
        },
      },
      orderBy: { key: 'asc' },
    });
    const saved = new Map(rows.map((row) => [row.key, Number(row.value)]));
    return Object.entries(defaults).flatMap(([action, fallback]) => [
      {
        key: `rate.${action}.limit`,
        value: saved.get(`rate.${action}.limit`) ?? fallback.limit,
        label: `${action} limit`,
      },
      {
        key: `rate.${action}.windowSeconds`,
        value: saved.get(`rate.${action}.windowSeconds`) ?? fallback.windowSeconds,
        label: `${action} window in seconds`,
      },
    ]);
  }
}
