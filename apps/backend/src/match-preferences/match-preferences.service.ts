import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { Gender } from '@prisma/client';
import * as Joi from 'joi';

export const matchPreferencesSchema = Joi.object({
  minAge: Joi.number().integer().min(18).max(100).optional().messages({
    'number.min': 'minAge must be at least 18',
    'number.max': 'minAge must be at most 100',
  }),
  maxAge: Joi.number().integer().min(18).max(100).optional().messages({
    'number.min': 'maxAge must be at least 18',
    'number.max': 'maxAge must be at most 100',
  }),
  preferredGender: Joi.array()
    .items(
      Joi.string().valid(
        'MALE',
        'FEMALE',
        'NON_BINARY',
        'OTHER',
        'PREFER_NOT_TO_SAY',
      ),
    )
    .max(5)
    .optional(),
  distance: Joi.number().integer().min(1).max(1000).optional().messages({
    'number.min': 'distance must be at least 1 km',
    'number.max': 'distance must be at most 1000 km',
  }),
});

export interface MatchPreferenceResponse {
  id: string;
  userId: string;
  minAge: number;
  maxAge: number;
  preferredGender: string[];
  distance: number;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class MatchPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async upsertPreferences(
    userId: string,
    data: {
      minAge?: number;
      maxAge?: number;
      preferredGender?: string[];
      distance?: number;
    },
  ): Promise<MatchPreferenceResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (
      data.minAge !== undefined &&
      data.maxAge !== undefined &&
      data.minAge > data.maxAge
    ) {
      throw new BadRequestException('minAge must not be greater than maxAge');
    }

    const existing = await this.prisma.matchPreference.findUnique({
      where: { userId },
    });

    let preference;
    if (existing) {
      preference = await this.prisma.matchPreference.update({
        where: { userId },
        data: {
          ...(data.minAge !== undefined && { minAge: data.minAge }),
          ...(data.maxAge !== undefined && { maxAge: data.maxAge }),
          ...(data.preferredGender !== undefined && {
            preferredGender: data.preferredGender as Gender[],
          }),
          ...(data.distance !== undefined && { distance: data.distance }),
        },
      });
    } else {
      preference = await this.prisma.matchPreference.create({
        data: {
          userId,
          minAge: data.minAge ?? 18,
          maxAge: data.maxAge ?? 99,
          preferredGender: (data.preferredGender ?? []) as Gender[],
          distance: data.distance ?? 50,
        },
      });
    }

    return {
      id: preference.id,
      userId: preference.userId,
      minAge: preference.minAge,
      maxAge: preference.maxAge,
      preferredGender: preference.preferredGender,
      distance: preference.distance,
      createdAt: preference.createdAt,
      updatedAt: preference.updatedAt,
    };
  }

  async getPreferences(userId: string): Promise<MatchPreferenceResponse> {
    const preference = await this.prisma.matchPreference.findUnique({
      where: { userId },
    });
    if (!preference) {
      throw new NotFoundException('Match preferences not found');
    }
    return {
      id: preference.id,
      userId: preference.userId,
      minAge: preference.minAge,
      maxAge: preference.maxAge,
      preferredGender: preference.preferredGender,
      distance: preference.distance,
      createdAt: preference.createdAt,
      updatedAt: preference.updatedAt,
    };
  }
}
