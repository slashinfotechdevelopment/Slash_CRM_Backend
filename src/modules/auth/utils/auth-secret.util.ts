import { timingSafeEqual } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';

function secret(config: ConfigService, name: 'JWT_SECRET' | 'OTP_HMAC_SECRET'): string {
  const value = config.get<string>(name);
  if (!value || !/^(?:[a-f0-9]{2}){32,128}$/i.test(value) || new Set(Buffer.from(value, 'hex')).size < 16) {
    throw new Error(name + ' must be separately generated with at least 32 random bytes encoded as hexadecimal.');
  }
  return value;
}

export function authenticationSecrets(config: ConfigService) {
  const jwt = secret(config, 'JWT_SECRET');
  const otp = secret(config, 'OTP_HMAC_SECRET');
  const signingBytes = Buffer.from(jwt, 'hex');
  const otpBytes = Buffer.from(otp, 'hex');
  if (signingBytes.length === otpBytes.length && timingSafeEqual(signingBytes, otpBytes)) {
    throw new Error('JWT_SECRET and OTP_HMAC_SECRET must be independently generated.');
  }
  return { jwt, otp };
}
