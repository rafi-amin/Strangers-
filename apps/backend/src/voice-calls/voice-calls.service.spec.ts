import { ConfigService } from '@nestjs/config';
import { VoiceCallStatus } from '@prisma/client';
import { VoiceCallsService } from './voice-calls.service';
import { AbuseRateLimitService } from '../moderation/abuse-rate-limit.service';

function setup() {
  let locked = false;
  const call = {
    id: 'call-1',
    matchId: 'match-1',
    requesterId: 'alice',
    receiverId: 'bob',
    roomName: 'sp-voice-private-1',
    status: VoiceCallStatus.RINGING as VoiceCallStatus,
    expiresAt: new Date(Date.now() + 30_000),
    acceptedAt: null,
    endedAt: null,
    createdAt: new Date(),
  };
  const participant = {
    userId: 'alice',
    matchId: 'match-1',
    match: { userOneId: 'alice', userTwoId: 'bob', status: 'ACTIVE' },
  };
  const prisma = {
    matchParticipant: {
      findUnique: jest.fn(async ({ where }: any) => ({
        ...participant,
        userId: where.userId,
      })),
    },
    profile: { findUnique: jest.fn(async () => ({ displayName: 'Alice' })) },
    voiceCall: {
      findUnique: jest.fn(async () => call),
      findFirst: jest.fn(async () => null),
      findMany: jest.fn(async () => []),
      create: jest.fn(async () => call),
      update: jest.fn(async ({ data }: any) => ({ ...call, ...data, status: data.status })),
      updateMany: jest.fn(async ({ data }: any) => {
        Object.assign(call, data);
        return { count: 1 };
      }),
    },
    voiceCallReport: { create: jest.fn(async () => ({ id: 'report-1' })) },
    $transaction: jest.fn(async (work: any) =>
      work({
        userBlock: { upsert: jest.fn() },
        randomMatch: { updateMany: jest.fn() },
        voiceCall: { updateMany: jest.fn() },
        matchParticipant: { deleteMany: jest.fn() },
      }),
    ),
  } as any;
  const redis = {
    client: {
      set: jest.fn(async (key: string) => {
        if (!key.startsWith('lock:')) return 'OK';
        if (locked) return null;
        locked = true;
        return 'OK';
      }),
      eval: jest.fn(async () => {
        locked = false;
        return 1;
      }),
      incr: jest.fn(async () => 1),
      expire: jest.fn(async () => 1),
    },
    publish: jest.fn(async () => 1),
  } as any;
  const config = {
    get: jest.fn(
      (key: string) =>
        ({
          LIVEKIT_URL: 'wss://voice.example.test',
          LIVEKIT_API_KEY: 'server-key',
          LIVEKIT_API_SECRET: 'server-secret-do-not-send',
        })[key],
    ),
  } as unknown as ConfigService;
  const limits = { consume: jest.fn(async () => undefined) } as unknown as AbuseRateLimitService;
  const safety = { report: jest.fn(async () => ({ id: 'safety-report-1' })) } as any;
  return {
    service: new VoiceCallsService(prisma, redis, config, limits, safety),
    prisma,
    redis,
    call,
  };
}

describe('VoiceCallsService', () => {
  it('sends call reports to the shared moderation queue with call evidence', async () => {
    const { service } = setup();
    await expect(
      service.report('alice', 'call-1', 'THREATS', 'They threatened me'),
    ).resolves.toEqual({
      reported: true,
      reportId: 'safety-report-1',
    });
  });

  it('creates a private ringing call and notifies only the matched receiver', async () => {
    const { service, prisma, redis } = setup();
    const result = await service.request('alice', 'match-1');
    expect(result.status).toBe(VoiceCallStatus.RINGING);
    expect(prisma.voiceCall.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ requesterId: 'alice', receiverId: 'bob' }),
      }),
    );
    expect(redis.publish).toHaveBeenCalledWith(
      'voice-call:events',
      expect.objectContaining({
        userIds: ['bob'],
        event: 'voice:incoming',
      }),
    );
  });

  it('issues a short lived room-scoped token only to an accepted conversation participant', async () => {
    const { service, call } = setup();
    call.status = VoiceCallStatus.ACCEPTED;
    const result = await service.credentials('alice', 'call-1');
    expect(result.url).toBe('wss://voice.example.test');
    expect(result.expiresInSeconds).toBe(90);
    const claims = JSON.parse(Buffer.from(result.token.split('.')[1], 'base64url').toString());
    expect(claims.video).toMatchObject({ room: 'sp-voice-private-1', roomJoin: true });
    expect(result.token).not.toContain('server-secret-do-not-send');
  });

  it('accepts a ringing call only for its invited receiver', async () => {
    const { service, redis } = setup();
    const result = await service.accept('bob', 'call-1');
    expect(result.status).toBe(VoiceCallStatus.ACCEPTED);
    expect(redis.publish).toHaveBeenCalledWith(
      'voice-call:events',
      expect.objectContaining({
        event: 'voice:accepted',
        userIds: ['alice', 'bob'],
      }),
    );
  });

  it('rejects credentials when the call has not been accepted', async () => {
    const { service } = setup();
    await expect(service.credentials('alice', 'call-1')).rejects.toMatchObject({ status: 409 });
  });
});
