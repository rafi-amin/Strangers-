import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { FirebaseService } from '../infrastructure/firebase/firebase.service';

describe('AuthService', () => {
  let service: AuthService;
  const mockPrisma = {
    user: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      delete: jest.fn(),
    },
  };
  const mockFirebase = {
    verifyIdToken: jest.fn(),
    deleteUser: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: FirebaseService, useValue: mockFirebase },
      ],
    }).compile();
    service = module.get(AuthService);
    jest.clearAllMocks();
  });

  it('creates a phone-only account from a verified Firebase token', async () => {
    mockFirebase.verifyIdToken.mockResolvedValue({ uid: 'firebase-uid' });
    mockPrisma.user.upsert.mockResolvedValue({
      id: 'user-id',
      firebaseUid: 'firebase-uid',
      email: null,
      role: 'USER',
      profile: null,
      interests: [],
    });

    const result = await service.register('valid-id-token');

    expect(mockFirebase.verifyIdToken).toHaveBeenCalledWith('valid-id-token');
    expect(mockPrisma.user.upsert).toHaveBeenCalledWith({
      where: { firebaseUid: 'firebase-uid' },
      update: {},
      create: { firebaseUid: 'firebase-uid', email: null },
      include: { profile: true, interests: { select: { interestId: true } } },
    });
    expect(result.email).toBeNull();
  });

  it('rejects an invalid Firebase token', async () => {
    mockFirebase.verifyIdToken.mockRejectedValue(new Error('invalid token'));
    await expect(service.register('bad-token')).rejects.toThrow(
      'Invalid or expired Firebase ID token',
    );
  });

  it('marks only adults eligible at the exact birthday boundary', () => {
    expect(service.isAdult(new Date('2008-12-29'), new Date('2026-12-29'))).toBe(true);
    expect(service.isAdult(new Date('2008-12-30'), new Date('2026-12-29'))).toBe(false);
  });

  it('returns the authenticated user profile', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: null,
      firebaseUid: 'firebase-uid',
      role: 'USER',
    });
    await expect(service.getProfile('user-id')).resolves.toMatchObject({
      id: 'user-id',
      firebaseUid: 'firebase-uid',
      email: null,
    });
  });
});
