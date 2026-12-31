import { ForbiddenException } from '@nestjs/common';
import { ModerationService } from './moderation.service';
import { SafetyService } from './safety.service';

describe('Moderation privacy and safety integration', () => {
  it('returns only limited account data to moderator user search', async () => {
    const prisma: any = {
      user: {
        findMany: jest.fn(async () => [
          {
            id: 'target-1',
            email: 'private@example.test',
            firebaseUid: 'firebase-private',
            role: 'USER',
            accountStatus: 'ACTIVE',
            suspendedUntil: null,
            createdAt: new Date('2026-01-01'),
            profile: {
              displayName: 'Visible name',
              country: 'BD',
              phoneNumber: '+880000000',
              birthdate: new Date('1990-01-01'),
              bio: 'private bio',
            },
          },
        ]),
        count: jest.fn(async () => 1),
      },
    };
    const service = new ModerationService(prisma, {} as any, {} as any);
    const result = await service.users();
    expect(result.items[0]).toEqual(
      expect.objectContaining({
        id: 'target-1',
        displayName: 'Visible name',
        country: 'BD',
        accountStatus: 'ACTIVE',
      }),
    );
    expect(JSON.stringify(result)).not.toContain('private@example.test');
    expect(JSON.stringify(result)).not.toContain('+880000000');
    expect(JSON.stringify(result)).not.toContain('private bio');
  });

  it('rejects evidence from a conversation the reporter is not currently in', async () => {
    const prisma: any = {
      user: { findUnique: jest.fn(async () => ({ id: 'target-1' })) },
      matchParticipant: { findUnique: jest.fn(async () => null) },
      safetyReport: { create: jest.fn() },
    };
    const service = new SafetyService(prisma, {} as any, { consume: jest.fn() } as any);
    await expect(
      service.report('reporter-1', {
        reportedUserId: 'target-1',
        reason: 'HARASSMENT',
        description: 'Abusive messages',
        matchId: 'match-1',
        messageId: 'message-1',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.safetyReport.create).not.toHaveBeenCalled();
  });
});
