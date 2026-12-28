import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { MatchPreferencesService } from './match-preferences.service';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { JoiValidationPipe } from '../common/pipes/joi-validation.pipe';
import { matchPreferencesSchema } from './match-preferences.service';

@Controller('match-preferences')
export class MatchPreferencesController {
  constructor(
    private readonly matchPreferencesService: MatchPreferencesService,
  ) {}

  @Post()
  @UseGuards(FirebaseAuthGuard)
  async upsert(
    @Req() req: { user: { id: string } },
    @Body(new JoiValidationPipe(matchPreferencesSchema)) body: unknown,
  ) {
    return this.matchPreferencesService.upsertPreferences(req.user.id, body as any);
  }

  @Get()
  @UseGuards(FirebaseAuthGuard)
  async get(@Req() req: { user: { id: string } }) {
    return this.matchPreferencesService.getPreferences(req.user.id);
  }
}
