import { Controller, Get, UseGuards, Req, Delete, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { FirebaseAuthGuard } from './guards/firebase-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { Roles } from './guards/roles.guard';
import { AllowRestrictedAccount } from './guards/firebase-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('me')
  @AllowRestrictedAccount()
  @UseGuards(FirebaseAuthGuard)
  async me(@Req() req: { user: { id: string; firebaseUid: string } }) {
    const user = await this.authService.getProfile(req.user.id);
    return { ...user, ...(await this.authService.ensureAccount(req.user.firebaseUid, user.email)) };
  }

  @Get('session')
  @AllowRestrictedAccount()
  @UseGuards(FirebaseAuthGuard)
  async session(@Req() req: { user: { id: string; firebaseUid: string; email: string | null } }) {
    return this.authService.ensureAccount(req.user.firebaseUid, req.user.email);
  }

  @Delete('account')
  @AllowRestrictedAccount()
  @UseGuards(FirebaseAuthGuard)
  async deleteAccount(@Req() req: { user: { id: string; firebaseUid: string; authTime: number } }) {
    if (Date.now() / 1000 - req.user.authTime > 300) {
      throw new UnauthorizedException('Please sign in again before deleting your account.');
    }
    await this.authService.deleteAccount(req.user.id, req.user.firebaseUid);
    return { deleted: true };
  }
}
