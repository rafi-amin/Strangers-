import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import * as Joi from 'joi';
import { HealthModule } from '../health/health.module';
import { InfrastructureModule } from '../infrastructure/infrastructure.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { InterestsModule } from '../interests/interests.module';
import { MatchPreferencesModule } from '../match-preferences/match-preferences.module';
import { MatchmakingModule } from '../matchmaking/matchmaking.module';
import { MessagingModule } from '../messaging/messaging.module';
import { VoiceCallsModule } from '../voice-calls/voice-calls.module';
import { ModerationModule } from '../moderation/moderation.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validationSchema: Joi.object({
        NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
        PORT: Joi.number().port().default(3000),
        DATABASE_URL: Joi.string().required(),
        REDIS_HOST: Joi.string().default('127.0.0.1'),
        REDIS_PORT: Joi.number().port().default(6379),
        CORS_ORIGIN: Joi.string().default('http://localhost:5173'),
        FIREBASE_PROJECT_ID: Joi.string().allow('').optional(),
        FIREBASE_CLIENT_EMAIL: Joi.string().allow('').optional(),
        FIREBASE_PRIVATE_KEY: Joi.string().allow('').optional(),
        LIVEKIT_URL: Joi.string().uri().allow('').optional(),
        LIVEKIT_API_KEY: Joi.string().allow('').optional(),
        LIVEKIT_API_SECRET: Joi.string().allow('').optional(),
      }),
      validationOptions: {
        abortEarly: true,
      },
    }),
    InfrastructureModule,
    AuthModule,
    UsersModule,
    InterestsModule,
    MatchPreferencesModule,
    MatchmakingModule,
    MessagingModule,
    VoiceCallsModule,
    ModerationModule,
    HealthModule,
  ],
})
export class AppModule {}
