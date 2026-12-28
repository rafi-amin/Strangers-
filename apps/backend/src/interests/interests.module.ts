import { Module } from '@nestjs/common';
import { InterestsService } from './interests.service';
import { InterestsController } from './interests.controller';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  providers: [InterestsService, PrismaService],
  controllers: [InterestsController],
  exports: [InterestsService],
})
export class InterestsModule {}
