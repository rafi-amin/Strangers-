import { Test, TestingModule } from '@nestjs/testing';
import { MatchPreferencesService } from './match-preferences.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';

describe('MatchPreferencesService', () => {
  let service: MatchPreferencesService;
  let prisma: PrismaService;

  const mockPrisma = {
    user: {
      findUnique: jest.fn(),
    },
    matchPreference: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MatchPreferencesService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get(MatchPreferencesService);
    prisma = module.get(PrismaService);
    jest.clearAllMocks();
  });

  it('should create match preferences when none exist', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-id' });
    mockPrisma.matchPreference.findUnique.mockResolvedValue(null);
    mockPrisma.matchPreference.create.mockResolvedValue({
      id: 'pref-id',
      userId: 'user-id',
      minAge: 25,
      maxAge: 35,
      preferredGender: ['FEMALE'],
      distance: 50,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.upsertPreferences('user-id', {
      minAge: 25,
      maxAge: 35,
      preferredGender: ['FEMALE'],
      distance: 50,
    });

    expect(mockPrisma.matchPreference.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-id',
        minAge: 25,
        maxAge: 35,
        preferredGender: ['FEMALE'],
        distance: 50,
        preferredCountry: null,
        voiceAvailable: true,
        voiceOnly: false,
      },
    });
    expect(result.minAge).toBe(25);
    expect(result.maxAge).toBe(35);
  });

  it('should update existing match preferences', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-id' });
    mockPrisma.matchPreference.findUnique.mockResolvedValue({
      id: 'pref-id',
      userId: 'user-id',
    });
    mockPrisma.matchPreference.update.mockResolvedValue({
      id: 'pref-id',
      userId: 'user-id',
      minAge: 30,
      maxAge: 40,
      preferredGender: ['MALE'],
      distance: 30,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.upsertPreferences('user-id', {
      minAge: 30,
      maxAge: 40,
      preferredGender: ['MALE'],
      distance: 30,
    });

    expect(mockPrisma.matchPreference.update).toHaveBeenCalledWith({
      where: { userId: 'user-id' },
      data: {
        minAge: 30,
        maxAge: 40,
        preferredGender: ['MALE'],
        distance: 30,
      },
    });
    expect(result.minAge).toBe(30);
  });

  it('should throw BadRequestException when minAge > maxAge', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-id' });

    await expect(
      service.upsertPreferences('user-id', { minAge: 50, maxAge: 30 }),
    ).rejects.toThrow('minAge must not be greater than maxAge');
  });

  it('should throw NotFoundException when user does not exist', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.upsertPreferences('user-id', { minAge: 25 }),
    ).rejects.toThrow('User not found');
  });

  it('should return existing preferences', async () => {
    mockPrisma.matchPreference.findUnique.mockResolvedValue({
      id: 'pref-id',
      userId: 'user-id',
      minAge: 18,
      maxAge: 99,
      preferredGender: [],
      distance: 50,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.getPreferences('user-id');

    expect(mockPrisma.matchPreference.findUnique).toHaveBeenCalledWith({
      where: { userId: 'user-id' },
    });
    expect(result.minAge).toBe(18);
    expect(result.maxAge).toBe(99);
  });

  it('should throw NotFoundException when preferences do not exist', async () => {
    mockPrisma.matchPreference.findUnique.mockResolvedValue(null);

    await expect(service.getPreferences('user-id')).rejects.toThrow(
      'Match preferences not found',
    );
  });
});
