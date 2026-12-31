import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import * as Joi from 'joi';
import { AdultEligibilityGuard } from '../auth/guards/adult-eligibility.guard';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { JoiValidationPipe } from '../common/pipes/joi-validation.pipe';
import { VoiceCallsService } from './voice-calls.service';

const reportSchema = Joi.object({
  reason: Joi.string()
    .valid('SPAM', 'HARASSMENT', 'THREATS', 'SEXUAL_CONTENT', 'SCAM', 'UNDERAGE', 'OTHER')
    .required(),
  description: Joi.string().trim().min(1).max(2000).required(),
});

@Controller('voice-calls')
@UseGuards(FirebaseAuthGuard, AdultEligibilityGuard)
export class VoiceCallsController {
  constructor(private readonly calls: VoiceCallsService) {}

  @Post('matches/:matchId/request')
  request(@Req() req: { user: { id: string } }, @Param('matchId') matchId: string) {
    return this.calls.request(req.user.id, matchId);
  }

  @Post(':callId/accept')
  accept(@Req() req: { user: { id: string } }, @Param('callId') callId: string) {
    return this.calls.accept(req.user.id, callId);
  }

  @Post(':callId/reject')
  reject(@Req() req: { user: { id: string } }, @Param('callId') callId: string) {
    return this.calls.reject(req.user.id, callId);
  }

  @Post(':callId/credentials')
  credentials(@Req() req: { user: { id: string } }, @Param('callId') callId: string) {
    return this.calls.credentials(req.user.id, callId);
  }

  @Post(':callId/end')
  end(@Req() req: { user: { id: string } }, @Param('callId') callId: string) {
    return this.calls.end(req.user.id, callId);
  }

  @Post(':callId/report')
  report(
    @Req() req: { user: { id: string } },
    @Param('callId') callId: string,
    @Body(new JoiValidationPipe(reportSchema)) body: { reason: string; description: string },
  ) {
    return this.calls.report(req.user.id, callId, body.reason, body.description);
  }

  @Post(':callId/block')
  block(@Req() req: { user: { id: string } }, @Param('callId') callId: string) {
    return this.calls.block(req.user.id, callId);
  }
}
