import { quotationsRoutes } from '../routes/quotations.routes';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { bad, choice } from '../../settings/utils/settings-input.util';
import type { Actor } from '../services/quotation-access.service';
import { QuotationCostsService } from '../services/quotation-costs.service';
import { QuotationDraftsService } from '../services/quotation-drafts.service';
import { QuotationLifecycleService, transitions } from '../services/quotation-lifecycle.service';
import { QuotationLookupsService } from '../services/quotation-lookups.service';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';
import { QuotationReadsService } from '../services/quotation-reads.service';

function revisionNumber(value?: string) {
  if (value === undefined) return undefined;
  if (!/^\d{1,10}$/.test(value) || Number(value) < 1 || Number(value) > 2147483646) bad('revision number');
  return Number(value);
}

@ApiTags('Quotations')
@ApiBearerAuth()
@Controller(quotationsRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class QuotationsController {
  constructor(private readonly reads: QuotationReadsService, private readonly drafts: QuotationDraftsService,
    private readonly lifecycle: QuotationLifecycleService, private readonly estimates: QuotationCostsService,
    private readonly lookups: QuotationLookupsService) {}

  @Get() @RequirePermissions(p.view)
  list(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.reads.list(actor, query); }

  @Get(quotationsRoutes.pendingPath) @RequirePermissions(p.view, p.decide)
  pending(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.reads.list(actor, query, true); }

  @Get(quotationsRoutes.lookupPath)
  lookup(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.lookups.get(actor, query); }

  @Post() @RequirePermissions(p.create)
  create(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.drafts.create(actor, input, false); }

  @Post(quotationsRoutes.previewPath) @HttpCode(200) @RequirePermissions(p.create)
  preview(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.drafts.create(actor, input, true); }

  @Get(quotationsRoutes.detailPath) @RequirePermissions(p.view)
  detail(@CurrentUser() actor: Actor, @Param('id') id: string, @Query('revision') version?: string) {
    return this.reads.detail(actor, id, revisionNumber(version));
  }

  @Patch(quotationsRoutes.updatePath) @RequirePermissions(p.view, p.edit)
  update(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.drafts.update(actor, id, input, false);
  }

  @Post(quotationsRoutes.previewUpdatePath) @HttpCode(200) @RequirePermissions(p.view, p.edit)
  previewUpdate(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.drafts.update(actor, id, input, true);
  }

  @Post(quotationsRoutes.transitionPath) @HttpCode(200) @RequirePermissions(p.view)
  transition(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('action') action: string, @Body() input: unknown) {
    return this.lifecycle.run(actor, id, choice(action, transitions, 'quotation operation'), input);
  }

  @Get(quotationsRoutes.costsPath) @RequirePermissions(p.view)
  costs(@CurrentUser() actor: Actor, @Param('id') id: string, @Query('revision') version?: string) {
    return this.estimates.read(actor, id, revisionNumber(version));
  }

  @Put(quotationsRoutes.saveCostsPath) @RequirePermissions(p.view, p.costView, p.costEdit)
  saveCosts(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.estimates.save(actor, id, input);
  }
}
