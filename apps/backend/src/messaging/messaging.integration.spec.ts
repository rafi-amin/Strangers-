import { TestingModule, Test } from '@nestjs/testing';
import { AdultEligibilityGuard } from '../auth/guards/adult-eligibility.guard';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { RedisService } from '../infrastructure/redis/redis.service';
import { AbuseRateLimitService } from '../moderation/abuse-rate-limit.service';
import { SafetyService } from '../moderation/safety.service';
import { MessagingController } from './messaging.controller';
import { MessagingService } from './messaging.service';

describe('Messaging controller and service integration', () => {
  let moduleFixture: TestingModule;
  let controller: MessagingController;
  let record: any = null;
  let created = 0;
  const matchParticipant = {
    findUnique: jest.fn(async ({ where }: any) =>
      where.userId === 'alice'
        ? {
            userId: 'alice',
            matchId: 'match-1',
            match: { userOneId: 'alice', userTwoId: 'bob', status: 'ACTIVE' },
          }
        : null,
    ),
    findMany: jest.fn(async () => []),
    deleteMany: jest.fn(async () => ({ count: 2 })),
  };
  const message = {
    findUnique: jest.fn(async () => record),
    findFirst: jest.fn(async () => null),
    findMany: jest.fn(async () => []),
    create: jest.fn(async ({ data }: any) => {
      created += 1;
      record = {
        id: 'message-1',
        ...data,
        createdAt: new Date(),
        deliveredAt: null,
        readAt: null,
      };
      return record;
    }),
    updateMany: jest.fn(async () => ({ count: 0 })),
    deleteMany: jest.fn(async () => ({ count: 0 })),
  };
  const prisma = {
    matchParticipant,
    message,
    messageReport: { create: jest.fn() },
    $transaction: jest.fn(async (work: any) =>
      work({
        randomMatch: { updateMany: jest.fn(async () => ({ count: 1 })) },
        voiceCall: { updateMany: jest.fn(async () => ({ count: 0 })) },
        matchParticipant,
        userBlock: { upsert: jest.fn() },
      }),
    ),
  };
  const redis = {
    client: { incr: jest.fn(async () => 1), expire: jest.fn(async () => 1) },
    publish: jest.fn(async () => 1),
  };
  const limits = { consume: jest.fn(async () => undefined) };

  beforeAll(async () => {
    moduleFixture = await Test.createTestingModule({
      controllers: [MessagingController],
      providers: [
        MessagingService,
        { provide: PrismaService, useValue: prisma },
        { provide: RedisService, useValue: redis },
        { provide: AbuseRateLimitService, useValue: limits },
        { provide: SafetyService, useValue: { block: jest.fn(), report: jest.fn() } },
      ],
    })
      .overrideGuard(FirebaseAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(AdultEligibilityGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = moduleFixture.get(MessagingController);
  });

  afterAll(async () => moduleFixture.close());

  beforeEach(() => {
    record = null;
    created = 0;
    jest.clearAllMocks();
  });

  it('rejects history access without active conversation membership', async () => {
    await expect(
      controller.history({ user: { id: 'alice' } }, 'not-my-match'),
    ).rejects.toMatchObject({ status: 403 });
    expect(message.findMany).not.toHaveBeenCalled();
  });

  it('stores an authorized message and returns the same row for an idempotent retry', async () => {
    const payload = { clientMessageId: 'retry-key-1', body: 'Hello there' };
    const first = await controller.send({ user: { id: 'alice' } }, 'match-1', payload);
    const second = await controller.send({ user: { id: 'alice' } }, 'match-1', payload);
    expect(first.message.id).toBe('message-1');
    expect(second.message.id).toBe('message-1');
    expect(created).toBe(1);
  });

  it('rejects oversized messages before persistence', async () => {
    await expect(
      controller.send({ user: { id: 'alice' } }, 'match-1', {
        clientMessageId: 'large',
        body: 'x'.repeat(2001),
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(message.create).not.toHaveBeenCalled();
  });

  it('rate limits newly persisted messages', async () => {
    limits.consume.mockRejectedValueOnce({ status: 429 });
    await expect(
      controller.send({ user: { id: 'alice' } }, 'match-1', {
        clientMessageId: 'rate-limited',
        body: 'Slow down',
      }),
    ).rejects.toMatchObject({ status: 429 });
    expect(message.create).not.toHaveBeenCalled();
  });
});
