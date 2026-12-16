import { publicDocumentsRoutes } from '../routes/public-documents.routes';
import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../auth/decorators/public.decorator';
import { object } from '../../settings/utils/settings-input.util';
import { ChangeOrderAcceptanceService } from '../services/change-order-acceptance.service';
import { DocumentLinksService } from '../services/document-links.service';
import { QuotationAcceptanceService } from '../services/quotation-acceptance.service';

@Controller(publicDocumentsRoutes.prefix)
@Public()
@Throttle({ default: { limit: 45, ttl: 60000 } })
export class PublicDocumentsController {
  constructor(private readonly links: DocumentLinksService, private readonly acceptance: QuotationAcceptanceService,
    private readonly changes: ChangeOrderAcceptanceService) {}

  @Header('Cache-Control', 'no-store, private') @Header('Referrer-Policy', 'no-referrer') @Header('X-Robots-Tag', 'noindex, nofollow, noarchive') @Post(publicDocumentsRoutes.viewPath) @HttpCode(200) view(@Body() input: unknown) { return this.links.view(object(input, ['token']).token); }

  @Header('Cache-Control', 'no-store, private') @Header('Referrer-Policy', 'no-referrer') @Header('X-Robots-Tag', 'noindex, nofollow, noarchive') @Post(publicDocumentsRoutes.pdfPath) @HttpCode(200) pdf(@Body() input: unknown) { return this.links.download(object(input, ['token']).token); }

  @Header('Cache-Control', 'no-store, private') @Header('Referrer-Policy', 'no-referrer') @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  @Header('X-Content-Type-Options', 'nosniff') @Post(publicDocumentsRoutes.attachmentPath) @HttpCode(200)
  attachment(@Body() input: unknown) {
    const body = object(input, ['token', 'attachment']);
    return this.links.attachment(body.token, body.attachment);
  }

  @Header('Cache-Control', 'no-store, private') @Header('Referrer-Policy', 'no-referrer') @Header('X-Robots-Tag', 'noindex, nofollow, noarchive') @Post(publicDocumentsRoutes.selectionPath) @HttpCode(200) selection(@Body() input: unknown) {
    return this.acceptance.preview({ token: object(input, ['token', 'optionalKeys']).token }, input);
  }

  @Header('Cache-Control', 'no-store, private') @Header('Referrer-Policy', 'no-referrer') @Header('X-Robots-Tag', 'noindex, nofollow, noarchive') @Post(publicDocumentsRoutes.acceptPath) @HttpCode(200) @Throttle({ default: { limit: 12, ttl: 60000 } })
  accept(@Body() input: unknown) {
    return this.acceptance.accept({ token: (input as Record<string, unknown> | null)?.token }, input);
  }

  @Header('Cache-Control', 'no-store, private') @Header('Referrer-Policy', 'no-referrer') @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  @Post(publicDocumentsRoutes.changeSelectionPath) @HttpCode(200)
  changeSelection(@Body() input: unknown) { return this.changes.preview({ token: object(input, ['token']).token }); }

  @Header('Cache-Control', 'no-store, private') @Header('Referrer-Policy', 'no-referrer') @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  @Post(publicDocumentsRoutes.changeAcceptPath) @HttpCode(200) @Throttle({ default: { limit: 12, ttl: 60000 } })
  changeAccept(@Body() input: unknown) { return this.changes.accept({ token: (input as Record<string, unknown> | null)?.token }, input); }

  @Header('Cache-Control', 'no-store, private') @Header('Referrer-Policy', 'no-referrer') @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  @Post(publicDocumentsRoutes.changeResponsePath) @HttpCode(200) @Throttle({ default: { limit: 12, ttl: 60000 } })
  changeResponse(@Body() input: unknown) { return this.changes.respond({ token: (input as Record<string, unknown> | null)?.token }, input); }

  @Header('Cache-Control', 'no-store, private') @Header('Referrer-Policy', 'no-referrer') @Header('X-Robots-Tag', 'noindex, nofollow, noarchive') @Post(publicDocumentsRoutes.responsePath) @HttpCode(200) @Throttle({ default: { limit: 12, ttl: 60000 } })
  response(@Body() input: unknown) {
    return this.acceptance.respond({ token: (input as Record<string, unknown> | null)?.token }, input);
  }
}
