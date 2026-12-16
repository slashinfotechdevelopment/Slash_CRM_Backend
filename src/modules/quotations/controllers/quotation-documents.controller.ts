import { quotationDocumentsRoutes } from '../routes/quotation-documents.routes';
import { CommercialPrivacy } from '../../commercial-documents/interceptors/commercial-privacy.interceptor';
import { Body, Controller, Get, Param, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { type Actor } from '../services/quotation-access.service';
import { QuotationDocumentsService } from '../services/quotation-documents.service';

@Controller(quotationDocumentsRoutes.prefix)
@UseGuards(JwtAuthGuard)
@UseInterceptors(CommercialPrivacy)
export class QuotationDocumentsController {
  constructor(
    private readonly quotationDocumentsService: QuotationDocumentsService,
  ) {}

  @Get()
  async status(@CurrentUser() actor: Actor, @Param('id') key: string, @Param('revision') rev: string) {
    return this.quotationDocumentsService.status(actor, key, rev);
  }

  @Get(quotationDocumentsRoutes.downloadPath)
  async download(@CurrentUser() actor: Actor, @Param('id') key: string, @Param('revision') rev: string, @Query('inline') inline?: string) {
    return this.quotationDocumentsService.download(actor, key, rev, inline);
  }

  @Post(quotationDocumentsRoutes.previewPath)
  async preview(@CurrentUser() actor: Actor, @Param('id') key: string, @Param('revision') rev: string, @Body() input: unknown) {
    return this.quotationDocumentsService.preview(actor, key, rev, input);
  }

  @Post(quotationDocumentsRoutes.renderPath)
  async render(@CurrentUser() actor: Actor, @Param('id') key: string, @Param('revision') rev: string, @Body() input: unknown) {
    return this.quotationDocumentsService.render(actor, key, rev, input);
  }
}
