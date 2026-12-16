import { billingSharingRoutes } from '../routes/billing-sharing.routes';
import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Public } from '../../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CommercialPrivacy } from '../../commercial-documents/interceptors/commercial-privacy.interceptor';
import { object } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { p } from '../services/billing-access.service';
import { BillingSharingService } from '../services/billing-sharing.service';

@Controller(billingSharingRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
@UseInterceptors(CommercialPrivacy)
export class BillingSharingController {
  constructor(private readonly sharing: BillingSharingService) {}

  @Get() @RequirePermissions(p.view, p.share)
  history(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.sharing.history(actor, id); }

  @Post() @RequirePermissions(p.view, p.share, p.download)
  create(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) { return this.sharing.create(actor, id, input); }

  @Delete(billingSharingRoutes.revokePath) @RequirePermissions(p.view, p.share)
  revoke(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('link') link: string) { return this.sharing.revoke(actor, id, link); }
}

@Controller(billingSharingRoutes.prefix2)
@Public() @Throttle({ default: { limit: 45, ttl: 60000 } })
@UseInterceptors(CommercialPrivacy)
export class PublicBillingController {
  constructor(private readonly sharing: BillingSharingService) {}

  @Post(billingSharingRoutes.pdfPath) @HttpCode(200)
  @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  pdf(@Body() input: unknown) { return this.sharing.publicFile(object(input, ['token']).token); }
}
