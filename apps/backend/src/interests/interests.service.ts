import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import * as Joi from 'joi';

export const interestNameSchema = Joi.object({
  name: Joi.string().min(1).max(50).required().messages({
    'string.min': 'Interest name must not be empty',
    'string.max': 'Interest name must be at most 50 characters',
    'any.required': 'Interest name is required',
    'string.empty': 'Interest name is required',
  }),
});

export const setInterestsSchema = Joi.object({
  interestIds: Joi.array()
    .items(Joi.string().uuid().required())
    .min(1)
    .max(20)
    .required()
    .messages({
      'array.min': 'At least one interest is required',
      'array.max': 'You can select at most 20 interests',
      'any.required': 'Interest IDs are required',
      'string.uuid': 'Each interest ID must be a valid UUID',
    }),
});

export interface InterestResponse {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class InterestsService {
  constructor(private readonly prisma: PrismaService) {}

  async createInterest(name: string): Promise<InterestResponse> {
    const existing = await this.prisma.interest.findUnique({
      where: { name },
    });
    if (existing) {
      throw new ConflictException('Interest already exists');
    }

    const interest = await this.prisma.interest.create({
      data: { name },
    });

    return {
      id: interest.id,
      name: interest.name,
      createdAt: interest.createdAt,
      updatedAt: interest.updatedAt,
    };
  }

  async getAllInterests(): Promise<InterestResponse[]> {
    const interests = await this.prisma.interest.findMany({
      orderBy: { name: 'asc' },
    });
    return interests.map((i) => ({
      id: i.id,
      name: i.name,
      createdAt: i.createdAt,
      updatedAt: i.updatedAt,
    }));
  }

  async setUserInterests(
    userId: string,
    interestIds: string[],
  ): Promise<{ userId: string; interestIds: string[] }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const validInterests = await this.prisma.interest.findMany({
      where: { id: { in: interestIds } },
      select: { id: true },
    });
    if (validInterests.length !== interestIds.length) {
      throw new NotFoundException('One or more interests not found');
    }

    await this.prisma.userInterest.deleteMany({
      where: { userId },
    });

    await this.prisma.userInterest.createMany({
      data: interestIds.map((interestId) => ({ userId, interestId })),
    });

    return { userId, interestIds };
  }

  async getUserInterests(userId: string): Promise<InterestResponse[]> {
    const userInterests = await this.prisma.userInterest.findMany({
      where: { userId },
      include: { interest: true },
    });
    return userInterests.map((ui) => ({
      id: ui.interest.id,
      name: ui.interest.name,
      createdAt: ui.interest.createdAt,
      updatedAt: ui.interest.updatedAt,
    }));
  }
}
