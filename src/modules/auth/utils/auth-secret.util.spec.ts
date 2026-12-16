import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { authenticationSecrets } from './auth-secret.util';

describe('authentication runtime secrets', () => {
  it('requires independent random signing and OTP HMAC keys', () => {
    const jwt = randomBytes(32).toString('hex');
    const otp = randomBytes(32).toString('hex');
    expect(authenticationSecrets(new ConfigService({ JWT_SECRET: jwt, OTP_HMAC_SECRET: otp }))).toEqual({ jwt, otp });
    expect(() => authenticationSecrets(new ConfigService({ JWT_SECRET: jwt, OTP_HMAC_SECRET: jwt.toUpperCase() })))
      .toThrow('must be independently generated');
  });

  it('rejects missing, short and predictable key values at startup', () => {
    const mock = (value: string | undefined) => ({ get: (name: string) =>
      name === 'JWT_SECRET' ? value : randomBytes(32).toString('hex') }) as ConfigService;
    for (const value of [undefined, 'placeholder', 'aa'.repeat(32)]) {
      expect(() => authenticationSecrets(mock(value))).toThrow('JWT_SECRET must be separately generated');
    }
  });
});
