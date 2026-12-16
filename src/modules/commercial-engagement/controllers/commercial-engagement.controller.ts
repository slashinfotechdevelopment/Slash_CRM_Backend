import { commercialEngagementRoutes } from '../routes/commercial-engagement.routes';
import { CommercialPrivacy } from '../../commercial-documents/interceptors/commercial-privacy.interceptor';
import { Body, Controller, Get, Param, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { Actor } from '../../settings/services/settings-store.service';
import { ChangeOrderAcceptanceService } from '../services/change-order-acceptance.service';
import { CommercialCommunicationService } from '../services/commercial-communication.service';
import { DocumentLinksService } from '../services/document-links.service';
import { QuotationAcceptanceService } from '../services/quotation-acceptance.service';
import { SelectionApprovalService } from '../services/selection-approval.service';

@Controller()
@UseGuards(JwtAuthGuard)
@UseInterceptors(CommercialPrivacy)
export class CommercialEngagementController {
  constructor(private readonly links: DocumentLinksService, private readonly communication: CommercialCommunicationService,
    private readonly acceptance: QuotationAcceptanceService, private readonly selection: SelectionApprovalService, private readonly changes: ChangeOrderAcceptanceService) {}

  @Get(commercialEngagementRoutes.listPath) list(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.links.history(actor, id); }

  @Post(commercialEngagementRoutes.createPath) create(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.links.create(actor, id, input);
  }

  @Post(commercialEngagementRoutes.revokePath) revoke(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('link') link: string) {
    return this.links.revoke(actor, id, link);
  }

  @Get(commercialEngagementRoutes.communicationsPath) communications(@CurrentUser() actor: Actor, @Param('id') id: string) {
    return this.communication.history(actor, id);
  }

  @Post(commercialEngagementRoutes.sharePath) share(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.communication.prepare(actor, id, input);
  }

  @Post(commercialEngagementRoutes.previewPath) preview(@CurrentUser() actor: Actor, @Param('document') document: string, @Body() input: unknown) {
    return this.acceptance.preview({ actor, document }, input);
  }

  @Post(commercialEngagementRoutes.acceptPath) accept(@CurrentUser() actor: Actor, @Param('document') document: string, @Body() input: unknown) {
    return this.acceptance.accept({ actor, document }, input);
  }

  @Post(commercialEngagementRoutes.respondPath) respond(@CurrentUser() actor: Actor, @Param('document') document: string, @Body() input: unknown) {
    return this.acceptance.respond({ actor, document }, input);
  }

  @Post(commercialEngagementRoutes.changePreviewPath)
  changePreview(@CurrentUser() actor: Actor, @Param('document') document: string) { return this.changes.preview({ actor, document }); }

  @Post(commercialEngagementRoutes.changeAcceptPath)
  changeAccept(@CurrentUser() actor: Actor, @Param('document') document: string, @Body() input: unknown) {
    return this.changes.accept({ actor, document }, input);
  }

  @Post(commercialEngagementRoutes.changeResponsePath)
  changeResponse(@CurrentUser() actor: Actor, @Param('document') document: string, @Body() input: unknown) {
    return this.changes.respond({ actor, document }, input);
  }

  @Get(commercialEngagementRoutes.reviewPath) review(@CurrentUser() actor: Actor, @Param('quote') quote: string) {
    return this.selection.review(actor, quote);
  }

  @Post(commercialEngagementRoutes.decidePath)
  decide(@CurrentUser() actor: Actor, @Param('quote') quote: string, @Param('request') request: string, @Body() input: unknown) {
    return this.selection.decide(actor, quote, request, input);
  }

  @Get(commercialEngagementRoutes.evidencePath) evidence(@CurrentUser() actor: Actor, @Param('quote') quote: string) {
    return this.acceptance.history(actor, quote);
  }

  @Get(commercialEngagementRoutes.dealPath) deal(@CurrentUser() actor: Actor, @Param('deal') deal: string) {
    return this.acceptance.deal(actor, deal);
  }
}
