import { Controller, Post, Get, Patch, Body, UseGuards, Req } from '@nestjs/common';
import { UsersService } from './users.service';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { JoiValidationPipe } from '../common/pipes/joi-validation.pipe';
import { createProfileSchema, updateProfileSchema, onboardingSchema } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post('profile')
  @UseGuards(FirebaseAuthGuard)
  async createProfile(
    @Req() req: { user: { id: string } },
    @Body(new JoiValidationPipe(createProfileSchema)) body: unknown,
  ) {
    return this.usersService.createProfile(req.user.id, body as any);
  }

  @Get('profile')
  @UseGuards(FirebaseAuthGuard)
  async getProfile(@Req() req: { user: { id: string } }) {
    return this.usersService.getProfile(req.user.id);
  }

  @Patch('profile')
  @UseGuards(FirebaseAuthGuard)
  async updateProfile(
    @Req() req: { user: { id: string } },
    @Body(new JoiValidationPipe(updateProfileSchema)) body: unknown,
  ) {
    return this.usersService.updateProfile(req.user.id, body as any);
  }

  @Patch('onboarding')
  @UseGuards(FirebaseAuthGuard)
  async updateOnboarding(
    @Req() req: { user: { id: string } },
    @Body(new JoiValidationPipe(onboardingSchema)) body: unknown,
  ) {
    return this.usersService.updateOnboarding(req.user.id, body as any);
  }
}
