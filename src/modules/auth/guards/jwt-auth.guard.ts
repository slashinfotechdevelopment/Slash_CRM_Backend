import { canUseDevelopmentOtp, isDevelopmentSession } from '../utils/development-otp.util';
import { activeLoginIdentity } from '../utils/auth-eligibility.util';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { JwtPayload } from '../types/auth-session.types';
import { PrismaService } from '../../../database/prisma.service';
import { SessionStatus } from '../../../generated/prisma/enums';

const verifiedIdentities = new WeakMap<Request, JwtPayload>();

export function verifiedRequestIdentity(request: Request) {
  return verifiedIdentities.get(request);
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    if (verifiedRequestIdentity(request)) return true;
    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException('Authentication token missing.');
    }

    try {
      const payload: JwtPayload = await this.jwtService.verifyAsync(token, {
        secret: this.configService.getOrThrow<string>('JWT_SECRET'),
      });

      if (!payload.sub || !payload.sessionId) {
        throw new UnauthorizedException('Authentication session required.');
      }
      const session = await this.prisma.userSession.findFirst({
        where: { id: payload.sessionId, userId: payload.sub, status: SessionStatus.ACTIVE, expiresAt: { gt: new Date() } },
        select: { id: true },
      });
      if (!session) {
        throw new UnauthorizedException('Session expired or revoked. Please log in again.');
      }

      // Verify user exists and is active
      if (isDevelopmentSession(payload.sessionId) && !canUseDevelopmentOtp(this.configService))
        throw new UnauthorizedException('Development sign-in is no longer authorized.');
      const user = await this.prisma.user.findFirst({
        where: { id: payload.sub, ...activeLoginIdentity },
        select: { userType: { select: { code: true } } },
      });

      if (!user?.userType) {
        throw new UnauthorizedException(
          'User account is disabled or deactivated.',
        );
      }

      // Attach decoded user payload to request
      const verified = { ...payload, userType: user.userType.code };
      verifiedIdentities.set(request, verified);
      (request as Request & { user: JwtPayload }).user = verified;
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}

