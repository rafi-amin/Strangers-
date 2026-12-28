import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { FirebaseModule } from '../infrastructure/firebase/firebase.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { FirebaseAuthGuard } from './guards/firebase-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { UsersModule } from '../users/users.module';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { AdultEligibilityGuard } from './guards/adult-eligibility.guard';

@Module({
  imports: [ConfigModule, FirebaseModule],
  providers: [AuthService, FirebaseAuthGuard, AdultEligibilityGuard, RolesGuard, PrismaService],
  controllers: [AuthController],
  exports: [AuthService, FirebaseAuthGuard, AdultEligibilityGuard, RolesGuard],
})
export class AuthModule {}
