import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InfrastructureModule } from '../infrastructure/infrastructure.module';
import { VoiceCallsController } from './voice-calls.controller';
import { VoiceCallsGateway } from './voice-calls.gateway';
import { VoiceCallsService } from './voice-calls.service';
import { ModerationModule } from '../moderation/moderation.module';

@Module({
  imports: [AuthModule, InfrastructureModule, ModerationModule],
  controllers: [VoiceCallsController],
  providers: [VoiceCallsService, VoiceCallsGateway],
  exports: [VoiceCallsService],
})
export class VoiceCallsModule {}
