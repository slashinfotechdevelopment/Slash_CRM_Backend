import { changeOrdersRoutes } from '../routes/change-orders.routes';
import { Body, Controller, Get, Header, Param, Patch, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CommercialPrivacy } from '../../commercial-documents/interceptors/commercial-privacy.interceptor';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { ChangeOrdersService } from '../services/change-orders.service';

@Controller()
@UseGuards(JwtAuthGuard)
@UseInterceptors(CommercialPrivacy)
export class ChangeOrdersController {
  constructor(private readonly orders: ChangeOrdersService) {}

  @Get(changeOrdersRoutes.listPath)
  list(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.orders.list(actor, query); }

  @Get(changeOrdersRoutes.detailPath)
  detail(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.orders.detail(actor, idText(id)); }

  @Post(changeOrdersRoutes.createPath)
  create(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.orders.create(actor, idText(id), input);
  }

  @Get(changeOrdersRoutes.choicesPath)
  choices(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.orders.choices(actor, idText(id)); }

  @Post(changeOrdersRoutes.previewPath)
  preview(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.orders.preview(actor, idText(id), input);
  }

  @Patch(changeOrdersRoutes.updatePath)
  update(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.orders.update(actor, idText(id), input);
  }

  @Post(changeOrdersRoutes.actionPath)
  action(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.orders.act(actor, idText(id), input);
  }

  @Get(changeOrdersRoutes.draftPath)
  @Header('X-Content-Type-Options', 'nosniff')
  draft(@CurrentUser() actor: Actor, @Param('id') id: string, @Query('templateId') template?: string) {
    return this.orders.draftPdf(actor, idText(id), template);
  }

  @Post(changeOrdersRoutes.renderPath)
  render(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('revision') revision: string) {
    return this.orders.pdf(actor, idText(id), idText(revision), true);
  }

  @Get(changeOrdersRoutes.pdfPath)
  @Header('X-Content-Type-Options', 'nosniff')
  pdf(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('revision') revision: string) {
    return this.orders.pdf(actor, idText(id), idText(revision), false);
  }
}
