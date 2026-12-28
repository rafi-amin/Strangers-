import { Test, TestingModule } from '@nestjs/testing';
import { InterestsService } from './interests.service';
import { PrismaService } from '../infrastructure/prisma/prisma.service';

describe('InterestsService', () => {
  let service: InterestsService;
  let prisma: PrismaService;

  const mockPrisma = {
    interest: {
      findUnique: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
    userInterest: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InterestsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get(InterestsService);
    prisma = module.get(PrismaService);
    jest.clearAllMocks();
  });

  it('should create a new interest', async () => {
    mockPrisma.interest.findUnique.mockResolvedValue(null);
    mockPrisma.interest.create.mockResolvedValue({
      id: 'interest-id',
      name: 'hiking',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.createInterest('hiking');

    expect(mockPrisma.interest.create).toHaveBeenCalledWith({
      data: { name: 'hiking' },
    });
    expect(result).toEqual({
      id: 'interest-id',
      name: 'hiking',
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
  });

  it('should throw ConflictException if interest already exists', async () => {
    mockPrisma.interest.findUnique.mockResolvedValue({
      id: 'interest-id',
      name: 'hiking',
    });

    await expect(service.createInterest('hiking')).rejects.toThrow(
      'Interest already exists',
    );
  });

  it('should return all interests ordered by name', async () => {
    mockPrisma.interest.findMany.mockResolvedValue([
      { id: '1', name: 'art', createdAt: new Date(), updatedAt: new Date() },
      { id: '2', name: 'music', createdAt: new Date(), updatedAt: new Date() },
    ]);

    const result = await service.getAllInterests();

    expect(mockPrisma.interest.findMany).toHaveBeenCalledWith({
      orderBy: { name: 'asc' },
    });
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('art');
  });

  it('should set user interests and replace existing ones', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-id' });
    mockPrisma.interest.findMany.mockResolvedValue([
      { id: 'interest-1' },
      { id: 'interest-2' },
    ]);
    mockPrisma.userInterest.deleteMany.mockResolvedValue({ count: 1 });
    mockPrisma.userInterest.createMany.mockResolvedValue({ count: 2 });

    const result = await service.setUserInterests('user-id', [
      'interest-1',
      'interest-2',
    ]);

    expect(mockPrisma.userInterest.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-id' },
    });
    expect(mockPrisma.userInterest.createMany).toHaveBeenCalledWith({
      data: [
        { userId: 'user-id', interestId: 'interest-1' },
        { userId: 'user-id', interestId: 'interest-2' },
      ],
    });
    expect(result).toEqual({
      userId: 'user-id',
      interestIds: ['interest-1', 'interest-2'],
    });
  });

  it('should throw NotFoundException when user does not exist', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.setUserInterests('user-id', ['interest-1']),
    ).rejects.toThrow('User not found');
  });

  it('should throw NotFoundException when an interest ID is invalid', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-id' });
    mockPrisma.interest.findMany.mockResolvedValue([{ id: 'interest-1' }]);

    await expect(
      service.setUserInterests('user-id', ['interest-1', 'interest-2']),
    ).rejects.toThrow('One or more interests not found');
  });

  it('should return user interests', async () => {
    mockPrisma.userInterest.findMany.mockResolvedValue([
      {
        interest: {
          id: 'interest-1',
          name: 'hiking',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
    ]);

    const result = await service.getUserInterests('user-id');

    expect(mockPrisma.userInterest.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-id' },
      include: { interest: true },
    });
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('hiking');
  });
});
