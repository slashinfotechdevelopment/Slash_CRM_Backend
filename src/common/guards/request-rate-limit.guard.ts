import { ExecutionContext, Injectable, UnauthorizedException, type Type } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions, InjectThrottlerStorage, ThrottlerException, ThrottlerGuard,
  type ThrottlerModuleOptions, type ThrottlerRequest, type ThrottlerStorage,
} from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { IS_PUBLIC_KEY } from '../../modules/auth/decorators/public.decorator';
import { JwtAuthGuard, verifiedRequestIdentity } from '../../modules/auth/guards/jwt-auth.guard';
import { operationRateLimit } from './request-rate-limit.policy';

const minute = 60_000;
export const rateLimits = { process: 12_000, network: 6_000, employee: 300, anonymous: 120 };

@Injectable()
export class RequestRateLimitGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storage: ThrottlerStorage,
    reflector: Reflector,
    private readonly authentication: JwtAuthGuard,
  ) { super(options, storage, reflector); }

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    await this.enforce(response, 'process', rateLimits.process);
    const network = await super.getTracker(request);
    await this.enforce(response, 'network:' + network, rateLimits.network);

    const targets = [context.getHandler(), context.getClass()];
    const guards = this.reflector.getAllAndMerge<Type[]>(GUARDS_METADATA, targets);
    if (!guards.includes(JwtAuthGuard) || this.reflector.getAllAndOverride(IS_PUBLIC_KEY, targets)) {
      await this.enforce(response, 'anonymous:' + network, rateLimits.anonymous);
      return super.canActivate(context);
    }

    try {
      await this.authentication.canActivate(context);
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) throw error;
      await this.enforce(response, 'anonymous:' + network, rateLimits.anonymous);
      await super.canActivate(context);
      throw error;
    }

    const identity = verifiedRequestIdentity(request);
    if (!identity) throw new UnauthorizedException('Invalid or expired authentication token.');
    await this.enforce(response, 'employee:' + identity.sub, rateLimits.employee);
    return super.canActivate(context);
  }

  protected async getTracker(request: Request) {
    const verified = verifiedRequestIdentity(request);
    return verified ? 'employee:' + verified.sub : 'ip:' + await super.getTracker(request);
  }

  protected handleRequest(props: ThrottlerRequest) {
    const request = props.context.switchToHttp().getRequest<Request>();
    const policy = verifiedRequestIdentity(request) && operationRateLimit(props.context);
    return super.handleRequest(policy ? { ...props, limit: Math.min(props.limit, policy) } : props);
  }

  private async enforce(response: Response, key: string, limit: number) {
    const result = await this.storageService.increment('aggregate:' + key, minute, limit, minute, 'aggregate');
    if (result.isBlocked) {
      response.setHeader('Retry-After', result.timeToBlockExpire);
      throw new ThrottlerException();
    }
  }
}
