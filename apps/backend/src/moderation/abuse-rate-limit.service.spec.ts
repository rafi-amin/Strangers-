import { AbuseRateLimitService } from './abuse-rate-limit.service';

describe('AbuseRateLimitService', () => {
  function setup(nextCount: number, settings: Array<{ key: string; value: unknown }> = []) {
    const prisma: any = { moderationSetting: { findMany: jest.fn(async () => settings) } };
    const redis: any = {
      client: { incr: jest.fn(async () => nextCount), expire: jest.fn(async () => 1) },
    };
    return { service: new AbuseRateLimitService(prisma, redis), prisma, redis };
  }

  it('sets the configured Redis counter expiry on the first action', async () => {
    const { service, redis } = setup(1, [
      { key: 'rate.report.limit', value: 12 },
      { key: 'rate.report.windowSeconds', value: 90 },
    ]);
    await expect(service.consume('user-1', 'report')).resolves.toBeUndefined();
    expect(redis.client.incr).toHaveBeenCalledWith('moderation:rate:report:user-1');
    expect(redis.client.expire).toHaveBeenCalledWith('moderation:rate:report:user-1', 90);
  });

  it('rejects over-limit abuse with HTTP 429', async () => {
    const { service, redis } = setup(6);
    await expect(service.consume('user-1', 'report')).rejects.toMatchObject({ status: 429 });
    expect(redis.client.expire).not.toHaveBeenCalled();
  });

  it('uses the default rate window when no setting has been saved', async () => {
    const { service, redis } = setup(1);
    await service.consume('user-1', 'voice_request');
    expect(redis.client.expire).toHaveBeenCalledWith('moderation:rate:voice_request:user-1', 60);
  });
});
