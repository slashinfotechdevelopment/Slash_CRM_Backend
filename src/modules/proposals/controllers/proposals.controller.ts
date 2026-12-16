import { proposalsRoutes } from '../routes/proposals.routes';
import { CommercialPrivacy } from '../../commercial-documents/interceptors/commercial-privacy.interceptor';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { bad, choice } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { outlines } from '../utils/proposal-content.util';
import { ProposalLookupsService } from '../services/proposal-lookups.service';
import { ProposalsService } from '../services/proposals.service';

function revision(value: string) {
  if (!/^\d{1,10}$/.test(value) || Number(value) < 1 || Number(value) > 2147483646) bad('revision number');
  return Number(value);
}

@Controller(proposalsRoutes.prefix)
@UseGuards(JwtAuthGuard)
@UseInterceptors(CommercialPrivacy)
export class ProposalsController {
  constructor(private readonly proposals: ProposalsService, private readonly lookups: ProposalLookupsService) {}

  @Get() list(@CurrentUser() actor: Actor, @Query() input: unknown) { return this.proposals.list(actor, input); }

  @Get(proposalsRoutes.lookupPath) lookup(@CurrentUser() actor: Actor, @Query() input: unknown) { return this.lookups.get(actor, input); }

  @Get(proposalsRoutes.outlinesPath) outlines() { return outlines; }

  @Get(proposalsRoutes.detailPath) detail(@CurrentUser() actor: Actor, @Param('id') id: string, @Query('revision') rev?: string) {
    return this.proposals.detail(actor, id, rev ? revision(rev) : undefined);
  }

  @Post() create(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.proposals.create(actor, input); }

  @Patch(proposalsRoutes.savePath) save(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.proposals.update(actor, id, input);
  }

  @Post(proposalsRoutes.actionPath) action(@CurrentUser() actor: Actor, @Param('id') id: string,
    @Param('action') action: string, @Body() input: unknown) { return this.proposals.action(actor, id, input, action); }

  @Get(proposalsRoutes.downloadPath) download(@CurrentUser() actor: Actor, @Param('id') id: string,
    @Param('revision') rev: string, @Query('inline') inline?: string) {
    return this.proposals.pdf(actor, id, revision(rev), inline === 'true' ? 'inline' : 'download');
  }

  @Post(proposalsRoutes.renderPath) render(@CurrentUser() actor: Actor, @Param('id') id: string,
    @Param('revision') rev: string, @Param('action') action: string) {
    return this.proposals.pdf(actor, id, revision(rev), choice(action, ['preview', 'retry'], 'render operation'));
  }
}
