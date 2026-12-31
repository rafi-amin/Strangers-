import { MatchmakingService } from './matchmaking.service';
import { RandomMatchStatus } from '@prisma/client';

const makeUser = (id: string) => ({
  id,
  profile: {
    birthdate: new Date('1990-01-01T00:00:00.000Z'),
    language: 'en',
    country: 'US',
    gender: 'unspecified',
    displayName: id,
  },
  matchPreference: {
    minAge: 18,
    maxAge: 99,
    preferredGender: [],
    preferredCountry: null,
    voiceAvailable: true,
    voiceOnly: false,
  },
  interests: [{ interestId: 'music' }],
});

function setup() {
  const members = new Map<string, number>();
  const online = new Set<string>();
  let locked = false;
  const redis = {
    client: {
      set: jest.fn(async (key: string, value: string, ...args: unknown[]) => {
        if (key.startsWith('lock:')) {
          if (locked) return null;
          locked = true;
          return 'OK';
        }
        if (key.startsWith('random-match:online:')) online.add(key.split(':').at(-1)!);
        return 'OK';
      }),
      eval: jest.fn(async () => {
        locked = false;
        return 1;
      }),
      zrangebyscore: jest.fn(async (_key: string, _min: string, max: number) =>
        [...members].filter(([, score]) => score <= max).map(([id]) => id),
      ),
      zrem: jest.fn(async (_key: string, ...ids: string[]) => {
        let count = 0;
        ids.forEach((id) => {
          if (members.delete(id)) count += 1;
        });
        return count;
      }),
      zadd: jest.fn(async (_key: string, _nx: string, score: number, id: string) => {
        if (members.has(id)) return 0;
        members.set(id, score);
        return 1;
      }),
      expire: jest.fn(async () => 1),
      zrange: jest.fn(async () => [...members.keys()]),
      zscore: jest.fn(async (_key: string, id: string) => members.get(id)?.toString() ?? null),
      exists: jest.fn(async (key: string) => (online.has(key.split(':').at(-1)!) ? 1 : 0)),
    },
    publish: jest.fn(async () => 1),
  } as any;

  const users = new Map([
    ['a', makeUser('a')],
    ['b', makeUser('b')],
  ]);
  const activeParticipants = new Map<string, string>();
  const createdMatch = {
    id: 'match-1',
    userOneId: 'a',
    userTwoId: 'b',
    status: RandomMatchStatus.INVITED,
    userOneAcceptedAt: null,
    userTwoAcceptedAt: null,
    invitationExpiresAt: new Date(Date.now() + 30_000),
    createdAt: new Date(),
    userOne: { ...makeUser('a'), profile: makeUser('a').profile },
    userTwo: { ...makeUser('b'), profile: makeUser('b').profile },
  };
  const prisma = {
    user: {
      findUnique: jest.fn(async ({ where }: any) => users.get(where.id) ?? null),
      findMany: jest.fn(async ({ where }: any) =>
        where.id.in.map((id: string) => users.get(id)).filter(Boolean),
      ),
    },
    matchParticipant: {
      findUnique: jest.fn(async ({ where }: any) => {
        const matchId = activeParticipants.get(where.userId);
        return matchId ? { userId: where.userId, matchId, match: createdMatch } : null;
      }),
    },
    userBlock: { findFirst: jest.fn(async () => null) },
    randomMatch: {
      findMany: jest.fn(async () => []),
      findUnique: jest.fn(async () => null),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(async (callback: any) =>
      callback({
        randomMatch: {
          create: jest.fn(async () => createdMatch),
          updateMany: jest.fn(async () => ({ count: 1 })),
        },
        voiceCall: { updateMany: jest.fn(async () => ({ count: 0 })) },
        matchParticipant: {
          createMany: jest.fn(async ({ data }: any) => {
            data.forEach((entry: any) => activeParticipants.set(entry.userId, entry.matchId));
            return { count: data.length };
          }),
          deleteMany: jest.fn(async () => ({ count: 0 })),
        },
      }),
    ),
  } as any;
  const auth = { isAdult: jest.fn(() => true) } as any;
  const service = new MatchmakingService(prisma, redis, auth);
  return { service, prisma, redis, members, online, activeParticipants, createdMatch };
}

describe('MatchmakingService', () => {
  it('serializes simultaneous queue joins and creates one invitation', async () => {
    const { service, prisma, activeParticipants } = setup();
    await Promise.all([service.joinQueue('a'), service.joinQueue('b')]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(activeParticipants.size).toBe(2);
  });

  it('treats duplicate queue requests as idempotent', async () => {
    const { service, members, prisma } = setup();
    await Promise.all([service.joinQueue('a'), service.joinQueue('a')]);
    expect(members.size).toBe(1);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('removes disconnected candidates instead of inviting them', async () => {
    const { service, redis, prisma, online } = setup();
    await service.joinQueue('b');
    online.delete('b');
    await service.joinQueue('a');
    expect(redis.client.zrem).toHaveBeenCalledWith('random-match:queue', 'b');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('excludes users blocked in either direction', async () => {
    const { service, prisma, redis } = setup();
    prisma.userBlock.findFirst.mockResolvedValue({ blockerId: 'b' });
    await service.joinQueue('b');
    await service.joinQueue('a');
    expect(redis.client.zrem).toHaveBeenCalledWith('random-match:queue', 'b');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('expires invitations and releases their participant slots', async () => {
    const { service, prisma } = setup();
    prisma.randomMatch.findMany.mockResolvedValue([
      { id: 'old-match', userOneId: 'a', userTwoId: 'b' },
    ]);
    expect(await service.expireInvitations()).toBe(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
