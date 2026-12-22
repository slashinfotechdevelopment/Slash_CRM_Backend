import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../database/prisma.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { canUseDevelopmentOtp, newDevelopmentSessionId } from './development-otp.util';

describe('Development OTP sessions', () => {
  const active = { NODE_ENV: 'development', DEV_DEFAULT_OTP_ENABLED: 'true', JWT_SECRET: 'dev-secret' };

  it.each([
    [active, true],
    [{ ...active, NODE_ENV: 'production' }, false],
    [{ ...active, NODE_ENV: 'test' }, false],
    [{ ...active, DEV_DEFAULT_OTP_ENABLED: 'false' }, false],
    [{ NODE_ENV: 'development', JWT_SECRET: 'dev-secret' }, false],
  ])('checks NODE_ENV and DEV_DEFAULT_OTP_ENABLED', (env, expected) => {
    expect(canUseDevelopmentOtp(new ConfigService(env))).toBe(expected);
  });

  it('allows a dev_ session when common OTP is enabled and blocks it when turned off', async () => {
    const configValues: Record<string, string> = { ...active };
    const config = new ConfigService(configValues);
    jest.spyOn(config, 'get').mockImplementation((key: string) => configValues[key]);
    const id = newDevelopmentSessionId();
    const findUser = jest.fn().mockResolvedValue({ userType: { code: 'SUPER_ADMIN' } });
    const state = {
      user: { findFirst: findUser }, userSession: { findFirst: jest.fn().mockResolvedValue({ id }) },
    };
    const jwt = {
      verifyAsync: jest.fn().mockResolvedValue({ sub: 'user-1', sessionId: id }),
    } as unknown as JwtService;
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) } as unknown as Reflector;
    const guard = new JwtAuthGuard(reflector, jwt, config, state as unknown as PrismaService);
    const context = () => ({
      getHandler: jest.fn(), getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: 'Bearer token' } }) }),
    }) as unknown as ExecutionContext;

    await expect(guard.canActivate(context())).resolves.toBe(true);
    expect(findUser).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ userType: { status: 'ACTIVE', code: { in: ['SUPER_ADMIN', 'EMPLOYEE'] } } }),
    }));

    configValues.DEV_DEFAULT_OTP_ENABLED = 'false';
    await expect(guard.canActivate(context())).rejects.toThrow(UnauthorizedException);
  });
});
