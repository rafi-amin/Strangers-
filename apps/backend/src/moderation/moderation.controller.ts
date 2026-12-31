import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import * as Joi from 'joi';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { JoiValidationPipe } from '../common/pipes/joi-validation.pipe';
import { ModerationService } from './moderation.service';
import { PermissionsGuard, RequirePermissions } from './permissions.guard';

const reportPatchSchema = Joi.object({
  status: Joi.string().valid('UNDER_REVIEW', 'RESOLVED', 'DISMISSED').required(),
  resolution: Joi.string().trim().max(1000).optional(),
});
const suspendSchema = Joi.object({
  reason: Joi.string().trim().min(1).max(500).required(),
  until: Joi.date().iso().optional(),
});
const reasonSchema = Joi.object({ reason: Joi.string().trim().min(1).max(500).required() });
const appealSchema = Joi.object({
  status: Joi.string().valid('ACCEPTED', 'REJECTED').required(),
  response: Joi.string().trim().min(1).max(1000).required(),
});
const settingSchema = Joi.object({ value: Joi.number().integer().required() });

@Controller('moderation')
@UseGuards(FirebaseAuthGuard, PermissionsGuard)
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get('overview') @RequirePermissions('analytics.read') overview() {
    return this.moderation.overview();
  }

  @Get('users')
  @RequirePermissions('users.read_limited')
  users(@Query('search') search = '', @Query('page') page = '1') {
    return this.moderation.users(search, Number(page) || 1);
  }

  @Get('reports')
  @RequirePermissions('reports.read')
  reports(
    @Query(
      'status',
      new JoiValidationPipe(
        Joi.string().valid('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED').optional(),
      ),
    )
    status?: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED',
    @Query('page') page = '1',
  ) {
    return this.moderation.reports(status, Number(page) || 1);
  }

  @Get('reports/:id') @RequirePermissions('reports.read') detail(@Param('id') id: string) {
    return this.moderation.reportDetail(id);
  }

  @Patch('reports/:id')
  @RequirePermissions('reports.review')
  updateReport(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
    @Body(new JoiValidationPipe(reportPatchSchema))
    body: { status: 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED'; resolution?: string },
  ) {
    return this.moderation.updateReport(req.user.id, id, body.status, body.resolution);
  }

  @Post('users/:id/suspend')
  @RequirePermissions('users.suspend')
  suspend(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
    @Body(new JoiValidationPipe(suspendSchema)) body: { reason: string; until?: Date },
  ) {
    return this.moderation.suspend(req.user.id, id, body.reason, body.until);
  }

  @Post('users/:id/ban')
  @RequirePermissions('users.ban')
  ban(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
    @Body(new JoiValidationPipe(reasonSchema)) body: { reason: string },
  ) {
    return this.moderation.ban(req.user.id, id, body.reason);
  }

  @Post('users/:id/restore')
  @RequirePermissions('users.restore')
  restore(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
    @Body(new JoiValidationPipe(reasonSchema)) body: { reason: string },
  ) {
    return this.moderation.restore(req.user.id, id, body.reason);
  }

  @Get('appeals')
  @RequirePermissions('appeals.read')
  appeals(
    @Query(
      'status',
      new JoiValidationPipe(Joi.string().valid('PENDING', 'ACCEPTED', 'REJECTED').optional()),
    )
    status?: 'PENDING' | 'ACCEPTED' | 'REJECTED',
    @Query('page') page = '1',
  ) {
    return this.moderation.appeals(status, Number(page) || 1);
  }

  @Patch('appeals/:id')
  @RequirePermissions('appeals.review')
  decide(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
    @Body(new JoiValidationPipe(appealSchema))
    body: { status: 'ACCEPTED' | 'REJECTED'; response: string },
  ) {
    return this.moderation.decideAppeal(req.user.id, id, body.status, body.response);
  }

  @Get('analytics') @RequirePermissions('analytics.read') analytics() {
    return this.moderation.analytics();
  }
  @Get('settings') @RequirePermissions('settings.read') settings() {
    return this.moderation.settings();
  }
  @Patch('settings/:key')
  @RequirePermissions('settings.write')
  updateSetting(
    @Req() req: { user: { id: string } },
    @Param('key') key: string,
    @Body(new JoiValidationPipe(settingSchema)) body: { value: number },
  ) {
    return this.moderation.updateSetting(req.user.id, key, body.value);
  }
  @Get('audit') @RequirePermissions('settings.read') audit(@Query('page') page = '1') {
    return this.moderation.audit(Number(page) || 1);
  }
}
