import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller';
import { InfrastructureModule } from '../infrastructure/infrastructure.module';

@Module({
  imports: [TerminusModule, InfrastructureModule],
  controllers: [HealthController],
})
export class HealthModule {}
