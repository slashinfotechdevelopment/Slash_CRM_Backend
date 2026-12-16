import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadProductionCredentials } from './production-credentials.config';
import { validateProductionRuntime } from './production-runtime.config';
import { trustedProxyAddresses } from './trusted-proxy.config';

describe('Production runtime', () => {
  let directory: string;
  let env: NodeJS.ProcessEnv;
  let credentials: Record<string, string>;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'slash-runtime-'));
    const creds = join(directory, 'credentials');
    mkdirSync(creds, { mode: 0o700 });
    env = {
      CREDENTIALS_DIRECTORY: creds, HOST: '127.0.0.1', SLASH_TRUSTED_PROXIES: '127.0.0.1', DB_HOST: '127.0.0.1',
      DB_USER: 'slash_runtime', DB_NAME: 'slash_crm_prod_fixture', DB_TLS_CA_FILE: join(directory, 'mysql-ca.pem'),
      STORAGE_LOCAL_ROOT: join(directory, 'storage'), SLASH_OTP_QUEUE_ROOT: join(directory, 'otp'),
      SLASH_PUBLIC_DOCUMENT_ORIGIN: 'https://crm.example.invalid', SLASH_CORS_TRUSTED_ORIGINS: 'https://crm.example.invalid',
      CLAMAV_ENABLED: 'true', SMTP_HOST: 'smtp.example.invalid', SMTP_SECURE: 'true',
      SMTP_USER: 'slash-test', SMTP_FROM_EMAIL: 'login@crm.example.invalid', SLASH_SETTINGS_KEY_VERSION: 'fixture1',
    };
    credentials = {
      JWT_SECRET: randomBytes(32).toString('hex'), OTP_HMAC_SECRET: randomBytes(32).toString('hex'),
      DB_PASSWORD: 'synthetic-db', SMTP_PASSWORD: 'synthetic-smtp',
      SLASH_SETTINGS_KEYS: JSON.stringify({ fixture1: randomBytes(32).toString('base64') }),
    };
    for (const [name, value] of Object.entries(credentials)) writeFileSync(join(creds, name), value + '\n', { mode: 0o600 });
  });

  afterEach(() => { rmSync(directory, { recursive: true, force: true }); });

  it('uses only service credential files and validates trusted production configuration', () => {
    loadProductionCredentials(env);
    expect(env).toMatchObject(credentials);
    expect(validateProductionRuntime(env)).toEqual({ host: '127.0.0.1', port: 5000, shutdownMs: 80_000 });
  });

  it('fails when the secret files are missing or environment overrides are present', () => {
    expect(() => loadProductionCredentials({ ...env, JWT_SECRET: 'fixture' })).toThrow(/service credential/);
    expect(() => loadProductionCredentials({ ...env, CREDENTIALS_DIRECTORY: directory })).toThrow(/credential JWT_SECRET/);
    expect(env.JWT_SECRET).toBeUndefined();
  });

  it.each([
    ['HOST', '0.0.0.0'], ['SLASH_TRUSTED_PROXIES', 'true'], ['CLAMAV_ENABLED', 'false'],
    ['SLASH_API_DOCS_ENABLED', 'true'], ['SLASH_ENABLE_ADMIN_BOOTSTRAP', 'true'], ['DB_USER', 'root'],
    ['DB_NAME', 'slash_infotech_crm'], ['SLASH_PUBLIC_DOCUMENT_ORIGIN', 'http://crm.example.invalid'],
    ['SLASH_SETTINGS_KEY_VERSION', 'missing'], ['SMTP_SECURE', 'false'], ['DB_CONNECTION_LIMIT', '-3'],
  ])('rejects insecure %s', (name, value) => {
    loadProductionCredentials(env);
    expect(() => validateProductionRuntime({ ...env, [name]: value })).toThrow();
  });

  it.each(['true', '0.0.0.0/0', '::/0', '::/64', '0:0:0:0:0:ffff:0:0/96', 'loopback', '127.0.0.1,,::1', '0'])(
    'rejects an indiscriminate or malformed proxy entry %s', value => {
      expect(() => trustedProxyAddresses(value)).toThrow();
    },
  );
});
