import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AdultEligibilityGuard } from '../auth/guards/adult-eligibility.guard';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { JoiValidationPipe } from '../common/pipes/joi-validation.pipe';
import { MatchmakingService } from './matchmaking.service';
import * as Joi from 'joi';

const blockSchema = Joi.object({ userId: Joi.string().uuid().required() });

@Controller('matchmaking')
@UseGuards(FirebaseAuthGuard, AdultEligibilityGuard)
export class MatchmakingController {
  constructor(private readonly matchmaking: MatchmakingService) {}

  @Post('queue')
  join(@Req() req: { user: { id: string } }) {
    return this.matchmaking.joinQueue(req.user.id);
  }

  @Delete('queue')
  cancelQueue(@Req() req: { user: { id: string } }) {
    return this.matchmaking.cancelQueue(req.user.id);
  }

  @Get('current')
  current(@Req() req: { user: { id: string } }) {
    return this.matchmaking.currentMatch(req.user.id);
  }

  @Post(':matchId/accept')
  accept(@Req() req: { user: { id: string } }, @Param('matchId') matchId: string) {
    return this.matchmaking.acceptInvitation(req.user.id, matchId);
  }

  @Post(':matchId/decline')
  decline(@Req() req: { user: { id: string } }, @Param('matchId') matchId: string) {
    return this.matchmaking.declineInvitation(req.user.id, matchId);
  }

  @Post(':matchId/finish')
  finish(@Req() req: { user: { id: string } }, @Param('matchId') matchId: string) {
    return this.matchmaking.finishMatch(req.user.id, matchId);
  }

  @Post('block')
  block(
    @Req() req: { user: { id: string } },
    @Body(new JoiValidationPipe(blockSchema)) body: { userId: string },
  ) {
    return this.matchmaking.blockUser(req.user.id, body.userId);
  }
}
