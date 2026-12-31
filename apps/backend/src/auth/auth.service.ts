import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { PrismaService } from '../infrastructure/prisma/prisma.service';
import { FirebaseService } from '../infrastructure/firebase/firebase.service';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  firebaseUid: string;
  role: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseService,
  ) {}

  async register(firebaseIdToken: string): Promise<AuthenticatedUser> {
    let decodedToken;
    try {
      decodedToken = await this.firebase.verifyIdToken(firebaseIdToken);
    } catch (err) {
      throw new UnauthorizedException('Invalid or expired Firebase ID token');
    }

    return this.ensureAccount(decodedToken.uid, decodedToken.email ?? null);
  }

  async ensureAccount(firebaseUid: string, email: string | null) {
    let user = await this.prisma.user.upsert({
      where: { firebaseUid },
      update: { ...(email ? { email } : {}) },
      create: { firebaseUid, email },
      include: { profile: true, interests: { select: { interestId: true } } },
    });
    if (
      user.accountStatus === 'SUSPENDED' &&
      user.suspendedUntil &&
      user.suspendedUntil <= new Date()
    ) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { accountStatus: 'ACTIVE', suspendedUntil: null },
        include: { profile: true, interests: { select: { interestId: true } } },
      });
    }
    return {
      id: user.id,
      email: user.email,
      firebaseUid: user.firebaseUid,
      role: user.role,
      accountStatus: user.accountStatus,
      suspendedUntil: user.suspendedUntil,
      adultEligible: user.profile ? this.isAdult(user.profile.birthdate) : false,
      onboardingComplete: Boolean(
        user.profile?.displayName &&
        user.profile.country &&
        user.profile.language &&
        user.interests.length > 0,
      ),
    };
  }

  isAdult(birthdate: Date, now = new Date()): boolean {
    let age = now.getFullYear() - birthdate.getUTCFullYear();
    const birthMonth = birthdate.getUTCMonth();
    const birthdayHasNotPassed =
      now.getMonth() < birthMonth ||
      (now.getMonth() === birthMonth && now.getDate() < birthdate.getUTCDate());
    if (birthdayHasNotPassed) age -= 1;
    return age >= 18;
  }

  async deleteAccount(userId: string, firebaseUid: string) {
    await this.firebase.deleteUser(firebaseUid);
    await this.prisma.$transaction(async (tx) => {
      await tx.adminAuditLog.create({
        data: {
          actorId: userId,
          action: 'ACCOUNT_DELETED',
          targetType: 'USER',
          targetId: userId,
          details: { source: 'self_service' },
        },
      });
      await tx.user.delete({ where: { id: userId } });
    });
  }

  async getProfile(userId: string): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, firebaseUid: true, role: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return user as AuthenticatedUser;
  }
}
