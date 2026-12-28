import { Module } from '@nestjs/common';
import { MatchPreferencesService } from './match-preferences.service';
import { MatchPreferencesController } from './match-preferences.controller';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  providers: [MatchPreferencesService, PrismaService],
  controllers: [MatchPreferencesController],
  exports: [MatchPreferencesService],
})
export class MatchPreferencesModule {}
