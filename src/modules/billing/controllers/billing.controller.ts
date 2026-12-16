import { billingRoutes } from '../routes/billing.routes';
import { Body, Controller, Get, Header, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { Actor } from '../../settings/services/settings-store.service';
import { p } from '../services/billing-access.service';
import { BillingDirectService } from '../services/billing-direct.service';
import { BillingDraftsService } from '../services/billing-drafts.service';
import { BillingLifecycleService } from '../services/billing-lifecycle.service';
import { BillingDocumentsService } from '../services/billing-documents.service';
import { BillingPolicyService } from '../services/billing-policy.service';
import { BillingRelatedService } from '../services/billing-related.service';
import { BillingReportExportsService } from '../services/billing-report-exports.service';
import { BillingStipendReportService } from '../services/billing-stipend-report.service';
import { BillingReadsService } from '../services/billing-reads.service';
import { BillingDebitsService } from '../services/billing-debits.service';
import { BillingRevisionService } from '../services/billing-revision.service';
import { BillingLookupsService } from '../services/billing-lookups.service';
import { BillingSourcesService } from '../services/billing-sources.service';
import { BillingAdjustmentsService } from '../services/billing-adjustments.service';
import { BillingWorkService } from '../services/billing-work.service';
import { BillingSchedulesService } from '../services/billing-schedules.service';

@ApiTags('Finance')
@ApiBearerAuth()
@Controller(billingRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class BillingController {
  constructor(private readonly sources: BillingSourcesService, private readonly direct: BillingDirectService,
    private readonly reads: BillingReadsService, private readonly drafts: BillingDraftsService, private readonly lifecycle: BillingLifecycleService,
    private readonly policy: BillingPolicyService, private readonly documents: BillingDocumentsService, private readonly schedules: BillingSchedulesService,
    private readonly adjustments: BillingAdjustmentsService, private readonly work: BillingWorkService, private readonly lookups: BillingLookupsService, private readonly debits: BillingDebitsService, private readonly revisions: BillingRevisionService, private readonly related: BillingRelatedService, private readonly exports: BillingReportExportsService, private readonly stipends: BillingStipendReportService) {}

  @Get(billingRoutes.summaryPath) @RequirePermissions(p.view)
  summary(@CurrentUser() actor: Actor, @Param('kind') kind: string, @Param('id') id: string) {
    return this.related.get(actor, kind, id);
  }

  @Get(billingRoutes.lookupPath) @RequirePermissions(p.view)
  lookup(@CurrentUser() actor: Actor, @Query() input: unknown) { return this.lookups.get(actor, input); }

  @Get(billingRoutes.agreementsPath) @RequirePermissions(p.view)
  agreements(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.reads.agreements(actor, query); }

  @Post(billingRoutes.registerPath) @RequirePermissions(p.view, p.create)
  register(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.sources.register(actor, input); }

  @Post(billingRoutes.registerDirectPath) @RequirePermissions(p.view, p.create)
  registerDirect(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.direct.create(actor, input); }

  @Get(billingRoutes.agreementPath) @RequirePermissions(p.view)
  agreement(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.sources.detail(actor, id); }

  @Get(billingRoutes.listPath) @RequirePermissions(p.view)
  list(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.reads.documents(actor, query); }

  @Post(billingRoutes.createPath) @RequirePermissions(p.view, p.create)
  create(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.drafts.create(actor, input); }

  @Get(billingRoutes.detailPath) @RequirePermissions(p.view)
  detail(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.reads.detail(actor, id); }

  @Post(billingRoutes.actionPath) @RequirePermissions(p.view) @HttpCode(200)
  action(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('action') action: string, @Body() input: unknown) {
    return this.lifecycle.change(actor, id, action, input);
  }

  @Get(billingRoutes.previewPath) @Header('Cache-Control', 'private, no-store') @RequirePermissions(p.view, p.download)
  preview(@CurrentUser() actor: Actor, @Param('id') id: string, @Query('template') template?: string) {
    return this.documents.preview(actor, id, template);
  }

  @Post(billingRoutes.renderPath) @RequirePermissions(p.view, p.download) @HttpCode(200)
  render(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.documents.render(actor, id); }

  @Get(billingRoutes.pdfPath) @Header('Cache-Control', 'private, no-store') @RequirePermissions(p.view, p.download)
  pdf(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.documents.file(actor, id); }

  @Post(billingRoutes.creditPath) @RequirePermissions(p.view, p.adjust)
  credit(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.adjustments.createCredit(actor, id, input);
  }

  @Post(billingRoutes.debitPath) @RequirePermissions(p.view, p.adjust)
  debit(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.debits.create(actor, id, input);
  }

  @Post(billingRoutes.revisingPath) @RequirePermissions(p.view, p.edit, p.create)
  revising(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.revisions.revise(actor, id, input);
  }

  @Get(billingRoutes.workListPath) @RequirePermissions(p.view, p.work)
  workList(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.work.list(actor, query); }

  @Post(billingRoutes.classifyWorkPath) @RequirePermissions(p.view, p.work)
  classifyWork(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.work.classify(actor, id, input);
  }

  @Post(billingRoutes.hourlyPath) @RequirePermissions(p.view, p.create)
  hourly(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.work.draft(actor, input); }

  @Get(billingRoutes.scheduleListPath) @RequirePermissions(p.view, p.schedule)
  scheduleList(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.schedules.list(actor, query); }

  @Post(billingRoutes.newSchedulePath) @RequirePermissions(p.view, p.schedule, p.create)
  newSchedule(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.schedules.create(actor, input); }

  @Put(billingRoutes.updateSchedulePath) @RequirePermissions(p.view, p.schedule)
  updateSchedule(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.schedules.update(actor, id, input);
  }

  @Post(billingRoutes.generatePath) @RequirePermissions(p.view, p.schedule, p.create)
  generate(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.schedules.generate(actor, id); }

  @Get(billingRoutes.rulesPath) @RequirePermissions(p.rules)
  rules(@CurrentUser() actor: Actor) { return this.policy.read(actor); }

  @Put(billingRoutes.saveRulesPath) @RequirePermissions(p.rules)
  saveRules(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.policy.save(actor, input); }

  @Get(billingRoutes.reportPath) @RequirePermissions(p.view, p.report)
  report(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.reads.register(actor, query); }

  @Get(billingRoutes.csvPath) @Header('Cache-Control', 'private, no-store') @RequirePermissions(p.view, p.report, p.export)
  csv(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.exports.csv(actor, query); }

  @Get(billingRoutes.excelPath) @Header('Cache-Control', 'private, no-store') @RequirePermissions(p.view, p.report, p.export)
  excel(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.exports.spreadsheet(actor, query); }

  @Get(billingRoutes.printedPath) @Header('Cache-Control', 'private, no-store') @RequirePermissions(p.view, p.report, p.export)
  printed(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.exports.print(actor, query); }

  @Get(billingRoutes.stipendReportPath) @RequirePermissions(p.view, p.report)
  stipendReport(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.stipends.read(actor, query); }
}
