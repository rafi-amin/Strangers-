import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InfrastructureModule } from '../infrastructure/infrastructure.module';
import { AbuseRateLimitService } from './abuse-rate-limit.service';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';
import { PermissionsGuard } from './permissions.guard';
import { SafetyController } from './safety.controller';
import { SafetyService } from './safety.service';

@Module({
  imports: [AuthModule, InfrastructureModule],
  controllers: [SafetyController, ModerationController],
  providers: [AbuseRateLimitService, SafetyService, ModerationService, PermissionsGuard],
  exports: [AbuseRateLimitService, SafetyService],
})
export class ModerationModule {}
