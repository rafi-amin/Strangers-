import { Module } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';
import { RedisService } from './redis/redis.service';
import { FirebaseModule } from './firebase/firebase.module';

@Module({
  imports: [FirebaseModule],
  providers: [PrismaService, RedisService],
  exports: [PrismaService, RedisService, FirebaseModule],
})
export class InfrastructureModule {}
