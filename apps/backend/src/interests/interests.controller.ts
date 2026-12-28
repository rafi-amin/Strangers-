import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { InterestsService } from './interests.service';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { JoiValidationPipe } from '../common/pipes/joi-validation.pipe';
import { setInterestsSchema, interestNameSchema } from './interests.service';

@Controller('interests')
export class InterestsController {
  constructor(private readonly interestsService: InterestsService) {}

  @Get()
  async getAll() {
    return this.interestsService.getAllInterests();
  }

  @Post()
  @UseGuards(FirebaseAuthGuard)
  async create(
    @Req() req: { user: { id: string; role: string } },
    @Body(new JoiValidationPipe(interestNameSchema)) body: { name: string },
  ) {
    if (req.user.role !== 'ADMIN') {
      throw new Error('Admin only');
    }
    return this.interestsService.createInterest(body.name);
  }

  @Post('me')
  @UseGuards(FirebaseAuthGuard)
  async setMyInterests(
    @Req() req: { user: { id: string } },
    @Body(new JoiValidationPipe(setInterestsSchema)) body: { interestIds: string[] },
  ) {
    return this.interestsService.setUserInterests(req.user.id, body.interestIds);
  }

  @Get('me')
  @UseGuards(FirebaseAuthGuard)
  async getMyInterests(@Req() req: { user: { id: string } }) {
    return this.interestsService.getUserInterests(req.user.id);
  }
}
