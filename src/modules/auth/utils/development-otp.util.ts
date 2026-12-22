import { randomBytes } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';

export function canUseDevelopmentOtp(config: ConfigService) {
  return config.get<string>('NODE_ENV') === 'development' &&
    String(config.get<string | boolean>('DEV_DEFAULT_OTP_ENABLED')).trim().toLowerCase() === 'true';
}

const developmentSessionPrefix = 'dev_';

export function newDevelopmentSessionId() {
  return developmentSessionPrefix + randomBytes(13).toString('hex');
}

export function isDevelopmentSession(id: string) {
  return id.startsWith(developmentSessionPrefix);
}
