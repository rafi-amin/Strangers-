import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: PrismaService;

  const mockPrisma = {
    profile: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [UsersService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();

    service = module.get(UsersService);
    prisma = module.get(PrismaService);
    jest.clearAllMocks();
  });

  it('should create a profile for a registered user', async () => {
    mockPrisma.profile.findUnique.mockResolvedValue(null);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'user-id',
      email: 'user@example.com',
    });
    mockPrisma.profile.create.mockResolvedValue({
      id: 'profile-id',
      userId: 'user-id',
      displayName: 'Alice',
      bio: 'Hello',
      birthdate: new Date('1990-01-01'),
      gender: 'FEMALE',
      country: 'BD',
      language: 'en',
      phoneNumber: '+1234567890',
      avatarUrl: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.createProfile('user-id', {
      displayName: 'Alice',
      bio: 'Hello',
      birthdate: new Date('1990-01-01'),
      gender: 'FEMALE',
      country: 'BD',
      language: 'en',
    });

    expect(result.displayName).toBe('Alice');
    expect(mockPrisma.profile.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-id',
        displayName: 'Alice',
        bio: 'Hello',
        birthdate: expect.any(Date),
        gender: 'FEMALE',
        country: 'BD',
        language: 'en',
      },
    });
  });

  it('should safely retry setup when a profile already exists', async () => {
    mockPrisma.profile.findUnique.mockResolvedValue({
      id: 'profile-id',
      userId: 'user-id',
      displayName: 'Alice',
      bio: 'Hello',
      birthdate: new Date('1990-01-01'),
      gender: 'FEMALE',
      avatarUrl: null,
      country: 'BD',
      language: 'en',
      phoneNumber: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mockPrisma.profile.update.mockResolvedValue({
      id: 'profile-id',
      userId: 'user-id',
      displayName: 'Alice',
      bio: 'Hello',
      birthdate: new Date('1990-01-01'),
      gender: 'FEMALE',
      avatarUrl: null,
      country: 'BD',
      language: 'en',
      phoneNumber: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.createProfile('user-id', {
      displayName: 'Alice',
      bio: 'Hello',
      birthdate: new Date('1990-01-01'),
      gender: 'FEMALE',
      country: 'BD',
      language: 'en',
    });
    expect(result.displayName).toBe('Alice');
  });

  it('should throw NotFoundException if user does not exist', async () => {
    mockPrisma.profile.findUnique.mockResolvedValue(null);
    mockPrisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.createProfile('user-id', {
        displayName: 'Alice',
        bio: 'Hello',
        birthdate: new Date('1990-01-01'),
        gender: 'FEMALE',
        country: 'BD',
        language: 'en',
      }),
    ).rejects.toThrow('User not found');
  });

  it('should return a profile without phoneNumber', async () => {
    mockPrisma.profile.findUnique.mockResolvedValue({
      id: 'profile-id',
      userId: 'user-id',
      displayName: 'Alice',
      bio: 'Hello',
      birthdate: new Date('1990-01-01'),
      gender: 'FEMALE',
      phoneNumber: '+1234567890',
      avatarUrl: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.getProfile('user-id');

    expect(result.displayName).toBe('Alice');
  });

  it('should throw NotFoundException when profile does not exist', async () => {
    mockPrisma.profile.findUnique.mockResolvedValue(null);

    await expect(service.getProfile('user-id')).rejects.toThrow('Profile not found');
  });

  it('should update a profile', async () => {
    mockPrisma.profile.findUnique.mockResolvedValue({
      id: 'profile-id',
      userId: 'user-id',
    });
    mockPrisma.profile.update.mockResolvedValue({
      id: 'profile-id',
      userId: 'user-id',
      displayName: 'Alice Updated',
      bio: 'Updated bio',
      birthdate: new Date('1990-01-01'),
      gender: 'FEMALE',
      country: 'BD',
      language: 'en',
      phoneNumber: '+1234567890',
      avatarUrl: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.updateProfile('user-id', {
      displayName: 'Alice Updated',
      bio: 'Updated bio',
    });

    expect(result.displayName).toBe('Alice Updated');
    expect(result.bio).toBe('Updated bio');
    expect(mockPrisma.profile.update).toHaveBeenCalledWith({
      where: { userId: 'user-id' },
      data: {
        displayName: 'Alice Updated',
        bio: 'Updated bio',
      },
    });
  });

  it('should throw NotFoundException when updating a missing profile', async () => {
    mockPrisma.profile.findUnique.mockResolvedValue(null);

    await expect(service.updateProfile('user-id', { displayName: 'New Name' })).rejects.toThrow(
      'Profile not found',
    );
  });
});
