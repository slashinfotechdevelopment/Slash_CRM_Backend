import { publicPaymentsRoutes } from '../routes/public-payments.routes';
import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../auth/decorators/public.decorator';
import { object } from '../../settings/utils/settings-input.util';
import { PaymentGatewayService } from '../services/payment-gateway.service';
import { PaymentReceiptSharingService } from '../services/payment-receipt-sharing.service';

@Controller(publicPaymentsRoutes.prefix)
@Public()
@Throttle({ default: { limit: 45, ttl: 60000 } })
export class PublicPaymentsController {
  constructor(
    private readonly sharing: PaymentReceiptSharingService,
    private readonly gateway: PaymentGatewayService,
  ) {}

  @Header('Cache-Control', 'no-store, private')
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  @Post(publicPaymentsRoutes.viewReceiptPath)
  @HttpCode(200)
  viewReceipt(@Body() input: unknown) {
    return this.sharing.publicView(object(input, ['token']).token);
  }

  @Header('Cache-Control', 'no-store, private')
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  @Post(publicPaymentsRoutes.downloadReceiptPath)
  @HttpCode(200)
  downloadReceipt(@Body() input: unknown) {
    return this.sharing.publicDownload(object(input, ['token']).token);
  }

  @Header('Cache-Control', 'no-store, private')
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  @Post(publicPaymentsRoutes.viewCheckoutPath)
  @HttpCode(200)
  viewCheckout(@Body() input: unknown) {
    return this.gateway.publicView(object(input, ['token']).token);
  }

  @Header('Cache-Control', 'no-store, private')
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  @Post(publicPaymentsRoutes.simulateAttemptPath)
  @HttpCode(200)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  simulateAttempt(@Body() input: unknown) {
    const token = (input as Record<string, unknown> | null)?.token;
    const body = input && typeof input === 'object' ? { ...(input as Record<string, unknown>) } : {};
    delete body.token;
    return this.gateway.publicSimulateAttempt(token, body);
  }
}
