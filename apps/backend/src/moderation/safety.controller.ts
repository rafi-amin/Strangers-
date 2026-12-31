import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import * as Joi from 'joi';
import { AllowRestrictedAccount, FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { JoiValidationPipe } from '../common/pipes/joi-validation.pipe';
import { SafetyService } from './safety.service';

const reportSchema = Joi.object({
  reportedUserId: Joi.string().uuid().required(),
  reason: Joi.string()
    .valid('SPAM', 'HARASSMENT', 'THREATS', 'SEXUAL_CONTENT', 'SCAM', 'UNDERAGE', 'OTHER')
    .required(),
  description: Joi.string().trim().min(1).max(2000).required(),
  matchId: Joi.string().uuid().optional(),
  messageId: Joi.string().uuid().optional(),
  voiceCallId: Joi.string().uuid().optional(),
});
const appealSchema = Joi.object({
  actionRef: Joi.string().uuid().required(),
  reason: Joi.string().trim().min(1).max(2000).required(),
});

@Controller('safety')
@UseGuards(FirebaseAuthGuard)
export class SafetyController {
  constructor(private readonly safety: SafetyService) {}

  @Get('blocks')
  blocks(@Req() req: { user: { id: string } }) {
    return this.safety.blocks(req.user.id);
  }

  @Post('users/:id/block')
  block(@Req() req: { user: { id: string } }, @Param('id') id: string) {
    return this.safety.block(req.user.id, id);
  }

  @Delete('users/:id/block')
  unblock(@Req() req: { user: { id: string } }, @Param('id') id: string) {
    return this.safety.unblock(req.user.id, id);
  }

  @Post('reports')
  report(
    @Req() req: { user: { id: string } },
    @Body(new JoiValidationPipe(reportSchema)) body: Parameters<SafetyService['report']>[1],
  ) {
    return this.safety.report(req.user.id, body);
  }

  @Post('appeals')
  @AllowRestrictedAccount()
  appeal(
    @Req() req: { user: { id: string } },
    @Body(new JoiValidationPipe(appealSchema)) body: { actionRef: string; reason: string },
  ) {
    return this.safety.appeal(req.user.id, body.actionRef, body.reason);
  }

  @Get('appeals')
  @AllowRestrictedAccount()
  myAppeals(@Req() req: { user: { id: string } }) {
    return this.safety.myAppeals(req.user.id);
  }
}
