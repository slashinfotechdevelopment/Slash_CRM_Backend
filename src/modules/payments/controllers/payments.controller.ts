import { paymentsRoutes } from '../routes/payments.routes';
import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequireAnyPermissions, RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { maxCommercialUpload, type Upload } from '../../commercial-documents/services/commercial-media.service';
import { CommercialPrivacy } from '../../commercial-documents/interceptors/commercial-privacy.interceptor';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { PaymentAllocationsService } from '../services/payment-allocations.service';
import { PaymentDraftEditService } from '../services/payment-draft-edit.service';
import { PaymentLifecycleService } from '../services/payment-lifecycle.service';
import { pp } from '../repositories/payment-audit.repository';
import { PaymentReadsService } from '../services/payment-reads.service';

@ApiTags('Payments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@UseInterceptors(CommercialPrivacy)
@Controller(paymentsRoutes.prefix)
export class PaymentsController {
  constructor(
    private readonly reads: PaymentReadsService,
    private readonly lifecycle: PaymentLifecycleService,
    private readonly draftEdit: PaymentDraftEditService,
    private readonly allocations: PaymentAllocationsService,
  ) {}

  @Get()
  @RequirePermissions(pp.view)
  list(@CurrentUser() actor: Actor, @Query() query: unknown) {
    return this.reads.list(actor, query);
  }

  @Get(paymentsRoutes.lookupsPath)
  @RequireAnyPermissions(pp.view, pp.record, pp.allocate, pp.reports)
  lookups(@CurrentUser() actor: Actor, @Query('clientId') clientId?: string) {
    return this.reads.lookups(actor, clientId);
  }

  @Get(paymentsRoutes.relatedPath)
  @RequirePermissions(pp.view)
  related(@CurrentUser() actor: Actor, @Param('kind') kind: string, @Param('entityId') entityId: string) {
    return this.reads.related(actor, kind, idText(entityId));
  }

  @Get(paymentsRoutes.invoiceSummaryPath)
  @RequirePermissions(pp.view)
  invoiceSummary(@CurrentUser() actor: Actor, @Param('invoiceId') invoiceId: string) {
    return this.reads.invoicePayments(actor, idText(invoiceId));
  }

  @Post()
  @RequirePermissions(pp.record)
  create(@CurrentUser() actor: Actor, @Body() input: unknown) {
    return this.draftEdit.create(actor, input);
  }

  @Get(paymentsRoutes.detailPath)
  @RequirePermissions(pp.view)
  detail(@CurrentUser() actor: Actor, @Param('id') id: string) {
    return this.reads.detail(actor, idText(id));
  }

  @Patch(paymentsRoutes.updateDraftPath)
  @RequirePermissions(pp.record)
  updateDraft(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.draftEdit.update(actor, idText(id), input);
  }

  @Post(paymentsRoutes.uploadEvidencePath)
  @RequirePermissions(pp.record)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload } }))
  uploadEvidence(@CurrentUser() actor: Actor, @Param('id') id: string, @UploadedFile() file?: Upload) {
    return this.lifecycle.attachEvidence(actor, idText(id), file);
  }

  @Get(paymentsRoutes.downloadEvidencePath)
  @RequirePermissions(pp.view)
  @Header('Cache-Control', 'no-store, private')
  downloadEvidence(@CurrentUser() actor: Actor, @Param('id') id: string) {
    return this.lifecycle.downloadAttachment(actor, idText(id));
  }

  @Post(paymentsRoutes.transitionPath)
  @RequireAnyPermissions(pp.record, pp.verify, pp.approve, pp.confirm)
  @HttpCode(200)
  transition(
    @CurrentUser() actor: Actor,
    @Param('id') id: string,
    @Param('action') action: string,
    @Body() input: unknown,
  ) {
    return this.lifecycle.transition(actor, idText(id), action, input);
  }

  @Post(paymentsRoutes.allocatePath)
  @RequirePermissions(pp.allocate)
  @HttpCode(200)
  allocate(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.allocations.allocate(actor, idText(id), input);
  }

  @Post(paymentsRoutes.autoAllocatePath)
  @RequirePermissions(pp.allocate)
  @HttpCode(200)
  autoAllocate(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.allocations.autoAllocateOldest(actor, idText(id), input);
  }

  @Post(paymentsRoutes.releasePath)
  @RequirePermissions(pp.allocate)
  @HttpCode(200)
  release(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.allocations.release(actor, idText(id), input);
  }
}
