import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import * as Joi from 'joi';
import { AdultEligibilityGuard } from '../auth/guards/adult-eligibility.guard';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { JoiValidationPipe } from '../common/pipes/joi-validation.pipe';
import { MessagingService } from './messaging.service';

const sendSchema = Joi.object({
  clientMessageId: Joi.string().min(1).max(100).required(),
  body: Joi.string().trim().min(1).max(2000).required(),
});
const idsSchema = Joi.object({ ids: Joi.array().items(Joi.string().uuid()).max(100).required() });
const readSchema = Joi.object({ throughId: Joi.string().uuid().optional() });
const reportSchema = Joi.object({
  reason: Joi.string()
    .valid('SPAM', 'HARASSMENT', 'THREATS', 'SEXUAL_CONTENT', 'SCAM', 'UNDERAGE', 'OTHER')
    .required(),
  description: Joi.string().trim().min(1).max(2000).required(),
  messageId: Joi.string().uuid().optional(),
});

@Controller('conversations')
@UseGuards(FirebaseAuthGuard, AdultEligibilityGuard)
export class MessagingController {
  constructor(private readonly messaging: MessagingService) {}

  @Get(':matchId/messages')
  history(
    @Req() req: { user: { id: string } },
    @Param('matchId') matchId: string,
    @Query('before') beforeId?: string,
  ) {
    return this.messaging.history(req.user.id, matchId, beforeId);
  }

  @Post(':matchId/messages')
  send(
    @Req() req: { user: { id: string } },
    @Param('matchId') matchId: string,
    @Body(new JoiValidationPipe(sendSchema)) body: { clientMessageId: string; body: string },
  ) {
    return this.messaging.sendMessage(req.user.id, matchId, body.clientMessageId, body.body);
  }

  @Post(':matchId/delivered')
  delivered(
    @Req() req: { user: { id: string } },
    @Param('matchId') matchId: string,
    @Body(new JoiValidationPipe(idsSchema)) body: { ids: string[] },
  ) {
    return this.messaging.acknowledgeDelivered(req.user.id, matchId, body.ids);
  }

  @Post(':matchId/read')
  read(
    @Req() req: { user: { id: string } },
    @Param('matchId') matchId: string,
    @Body(new JoiValidationPipe(readSchema)) body: { throughId?: string },
  ) {
    return this.messaging.markRead(req.user.id, matchId, body.throughId);
  }

  @Post(':matchId/leave')
  leave(@Req() req: { user: { id: string } }, @Param('matchId') matchId: string) {
    return this.messaging.leave(req.user.id, matchId);
  }

  @Post(':matchId/block')
  block(@Req() req: { user: { id: string } }, @Param('matchId') matchId: string) {
    return this.messaging.block(req.user.id, matchId);
  }

  @Post(':matchId/report')
  report(
    @Req() req: { user: { id: string } },
    @Param('matchId') matchId: string,
    @Body(new JoiValidationPipe(reportSchema))
    body: { reason: string; description: string; messageId?: string },
  ) {
    return this.messaging.report(
      req.user.id,
      matchId,
      body.reason,
      body.description,
      body.messageId,
    );
  }
}
