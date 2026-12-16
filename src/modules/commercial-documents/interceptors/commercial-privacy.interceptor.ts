import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';

@Injectable()
export class CommercialPrivacy implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const response = context.switchToHttp().getResponse<Response>();
    response.set({ 'Cache-Control': 'no-store, private', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff' });
    return next.handle();
  }
}
