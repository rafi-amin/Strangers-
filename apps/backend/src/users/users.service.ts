import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { Gender } from '@prisma/client';
import * as Joi from 'joi';

export const createProfileSchema = Joi.object({
  displayName: Joi.string().min(2).max(50).required().messages({
    'string.min': 'Display name must be at least 2 characters',
    'string.max': 'Display name must be at most 50 characters',
    'any.required': 'Display name is required',
    'string.empty': 'Display name is required',
  }),
  bio: Joi.string().max(500).optional().allow('').messages({
    'string.max': 'Bio must be at most 500 characters',
  }),
  birthdate: Joi.date().iso().required().messages({
    'date.format': 'Birthdate must be a valid ISO date',
    'any.required': 'Birthdate is required',
  }),
  country: Joi.string().length(2).uppercase().required(),
  language: Joi.string().min(2).max(12).required(),
  gender: Joi.string()
    .valid('MALE', 'FEMALE', 'NON_BINARY', 'OTHER', 'PREFER_NOT_TO_SAY')
    .required()
    .messages({
      'any.only': 'Gender must be one of MALE, FEMALE, NON_BINARY, OTHER, PREFER_NOT_TO_SAY',
      'any.required': 'Gender is required',
    }),
});

export const onboardingSchema = Joi.object({
  country: Joi.string().length(2).uppercase().required(),
  language: Joi.string().min(2).max(12).required(),
  interestIds: Joi.array().items(Joi.string().uuid()).min(1).max(20).required(),
});

export const updateProfileSchema = Joi.object({
  displayName: Joi.string().min(2).max(50).optional().messages({
    'string.min': 'Display name must be at least 2 characters',
    'string.max': 'Display name must be at most 50 characters',
  }),
  bio: Joi.string().max(500).optional().allow('').messages({
    'string.max': 'Bio must be at most 500 characters',
  }),
  birthdate: Joi.date().iso().optional().messages({
    'date.format': 'Birthdate must be a valid ISO date',
  }),
  gender: Joi.string()
    .valid('MALE', 'FEMALE', 'NON_BINARY', 'OTHER', 'PREFER_NOT_TO_SAY')
    .optional()
    .messages({
      'any.only': 'Gender must be one of MALE, FEMALE, NON_BINARY, OTHER, PREFER_NOT_TO_SAY',
    }),
  country: Joi.string().length(2).uppercase().optional(),
  language: Joi.string().min(2).max(12).optional(),
});

export interface ProfileResponse {
  id: string;
  displayName: string;
  bio: string | null;
  birthdate: Date;
  gender: string;
  avatarUrl: string | null;
  country: string | null;
  language: string | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async createProfile(
    userId: string,
    data: {
      displayName: string;
      bio?: string;
      birthdate: Date | string;
      gender: string;
      country: string;
      language: string;
    },
  ): Promise<ProfileResponse> {
    const existing = await this.prisma.profile.findUnique({
      where: { userId },
    });
    if (existing) {
      return this.updateProfile(userId, data);
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const birthdate = new Date(data.birthdate);
    if (!this.isAdult(birthdate)) {
      throw new BadRequestException('You must be 18 or older to use Strangers+.');
    }

    const profile = await this.prisma.profile.create({
      data: {
        userId,
        displayName: data.displayName,
        bio: data.bio ?? null,
        birthdate,
        gender: data.gender as Gender,
        country: data.country,
        language: data.language,
      },
    });

    return this.toProfileResponse(profile);
  }

  async updateOnboarding(
    userId: string,
    data: { country: string; language: string; interestIds: string[] },
  ) {
    const profile = await this.prisma.profile.findUnique({ where: { userId } });
    if (!profile || !this.isAdult(profile.birthdate)) {
      throw new BadRequestException('Adult profile setup is required first.');
    }
    const found = await this.prisma.interest.findMany({
      where: { id: { in: data.interestIds } },
      select: { id: true },
    });
    if (found.length !== data.interestIds.length) {
      throw new NotFoundException('One or more interests were not found.');
    }
    await this.prisma.$transaction([
      this.prisma.profile.update({
        where: { userId },
        data: { country: data.country, language: data.language },
      }),
      this.prisma.userInterest.deleteMany({ where: { userId } }),
      this.prisma.userInterest.createMany({
        data: data.interestIds.map((interestId) => ({ userId, interestId })),
      }),
    ]);
    return { complete: true };
  }

  private isAdult(birthdate: Date, now = new Date()): boolean {
    let age = now.getFullYear() - birthdate.getUTCFullYear();
    const birthMonth = birthdate.getUTCMonth();
    const birthdayHasNotPassed =
      now.getMonth() < birthMonth ||
      (now.getMonth() === birthMonth && now.getDate() < birthdate.getUTCDate());
    if (birthdayHasNotPassed) age -= 1;
    return age >= 18;
  }

  async getProfile(userId: string): Promise<ProfileResponse> {
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
    });
    if (!profile) {
      throw new NotFoundException('Profile not found');
    }

    return this.toProfileResponse(profile);
  }

  async updateProfile(
    userId: string,
    data: {
      displayName?: string;
      bio?: string;
      birthdate?: Date | string;
      gender?: string;
      country?: string;
      language?: string;
    },
  ): Promise<ProfileResponse> {
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
    });
    if (!profile) {
      throw new NotFoundException('Profile not found');
    }

    if (data.birthdate !== undefined && !this.isAdult(new Date(data.birthdate))) {
      throw new BadRequestException('You must be 18 or older to use Strangers+.');
    }

    const updated = await this.prisma.profile.update({
      where: { userId },
      data: {
        ...(data.displayName !== undefined && { displayName: data.displayName }),
        ...(data.bio !== undefined && { bio: data.bio ?? null }),
        ...(data.birthdate !== undefined && {
          birthdate: new Date(data.birthdate),
        }),
        ...(data.gender !== undefined && { gender: data.gender as Gender }),
        ...(data.country !== undefined && { country: data.country }),
        ...(data.language !== undefined && { language: data.language }),
      },
    });

    return this.toProfileResponse(updated);
  }

  private toProfileResponse(profile: {
    id: string;
    displayName: string;
    bio: string | null;
    birthdate: Date;
    gender: string;
    avatarUrl: string | null;
    country: string | null;
    language: string | null;
    createdAt: Date;
    updatedAt: Date;
    phoneNumber: string | null;
  }): ProfileResponse {
    // phoneNumber is intentionally omitted from the public profile response
    return {
      id: profile.id,
      displayName: profile.displayName,
      bio: profile.bio,
      birthdate: profile.birthdate,
      gender: profile.gender,
      avatarUrl: profile.avatarUrl,
      country: profile.country,
      language: profile.language,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }
}
