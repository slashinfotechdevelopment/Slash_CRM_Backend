import { isIP } from 'node:net';
import { isAbsolute } from 'node:path';
import { trustedProxyAddresses } from './trusted-proxy.config';

export const loopbackAddresses = ['127.0.0.1', '::1'] as const;
export const productionRequiredNames = [
  'DB_HOST', 'DB_USER', 'DB_NAME', 'DB_TLS_CA_FILE', 'SMTP_HOST', 'SMTP_USER', 'SMTP_FROM_EMAIL',
  'STORAGE_LOCAL_ROOT', 'SLASH_OTP_QUEUE_ROOT', 'SLASH_PUBLIC_DOCUMENT_ORIGIN', 'SLASH_CORS_TRUSTED_ORIGINS',
] as const;

export function integerSetting(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number) {
  const raw = env[name] ?? String(fallback);
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max)
    throw new Error('Invalid ' + name + '.');
  return value;
}

export function validateProductionRuntime(env: NodeJS.ProcessEnv) {
  if ([env.DEV_DEFAULT_OTP_ENABLED, env.DEV_OTP_ENABLED,
    env.DEFAULT_OTP_ENABLED].some(value => /^(true|1)$/i.test(value?.trim() ?? '')))
    throw new Error('Production fixed OTP is forbidden.');
  for (const name of productionRequiredNames) {
    if (!env[name]?.trim()) throw new Error('Missing production setting ' + name + '.');
  }
  const host = env.HOST ?? '127.0.0.1';
  if (host !== '127.0.0.1' && host !== '::1') throw new Error('Production HOST must bind to loopback.');
  const proxies = trustedProxyAddresses(env.SLASH_TRUSTED_PROXIES);
  if (!proxies || !proxies.every(ip => ip === '127.0.0.1' || ip === '::1'))
    throw new Error('Production requires explicit local reverse proxy addresses.');
  const port = integerSetting(env, 'PORT', 5000, 1024, 65535);
  integerSetting(env, 'DB_PORT', 3306, 1, 65535);
  integerSetting(env, 'DB_CONNECTION_LIMIT', 10, 1, 100);
  integerSetting(env, 'DB_CONNECT_TIMEOUT_MS', 5000, 1000, 30_000);
  integerSetting(env, 'DB_ACQUIRE_TIMEOUT_MS', 5000, 1000, 30_000);
  integerSetting(env, 'DB_SOCKET_TIMEOUT_MS', 65_000, 20_000, 120_000);
  integerSetting(env, 'DB_STARTUP_TIMEOUT_MS', 15_000, 3000, 60_000);
  integerSetting(env, 'SMTP_PORT', 465, 1, 65535);
  integerSetting(env, 'CLAMAV_PORT', 3310, 1, 65535);
  const shutdownMs = integerSetting(env, 'SLASH_SHUTDOWN_TIMEOUT_MS', 80_000, 5000, 120_000);
  if (env.DB_USER?.toLowerCase() === 'root' || !/^[a-zA-Z0-9_]{1,64}$/.test(env.DB_NAME ?? '') ||
      env.DB_NAME === 'slash_infotech_crm') throw new Error('Production requires a dedicated MySQL database and user.');
  for (const name of ['STORAGE_LOCAL_ROOT', 'SLASH_OTP_QUEUE_ROOT', 'DB_TLS_CA_FILE'] as const) {
    if (!isAbsolute(env[name] ?? '')) throw new Error(name + ' must use an absolute path.');
  }
  if (env.SLASH_API_DOCS_ENABLED === 'true' || env.SLASH_ENABLE_ADMIN_BOOTSTRAP === 'true')
    throw new Error('Production Swagger and development bootstrap must be disabled.');
  if (env.CLAMAV_ENABLED !== 'true' || (env.CLAMAV_HOST && !isIP(env.CLAMAV_HOST)))
    throw new Error('Production requires an explicitly enabled ClamAV scanner with a local address.');
  if (env.CLAMAV_HOST && env.CLAMAV_HOST !== '127.0.0.1' && env.CLAMAV_HOST !== '::1')
    throw new Error('The production scanner must bind to loopback.');
  if (env.SMTP_SECURE !== 'true' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.SMTP_FROM_EMAIL ?? ''))
    throw new Error('Production SMTP requires implicit TLS and a valid sender.');
  validatePublicOrigin(env);
  validateSettingsKeys(env);
  return { host, port, shutdownMs };
}

function validatePublicOrigin(env: NodeJS.ProcessEnv) {
  try {
    const value = env.SLASH_PUBLIC_DOCUMENT_ORIGIN ?? '';
    const origin = new URL(value);
    if (origin.protocol !== 'https:' || ![origin.origin, origin.origin + '/'].includes(value) ||
        !env.SLASH_CORS_TRUSTED_ORIGINS?.split(',').some(entry =>
          [origin.origin, origin.origin + '/'].includes(entry.trim()))) throw new Error();
  } catch {
    throw new Error('The production public document origin must be a trusted HTTPS origin.');
  }
}

function validateSettingsKeys(env: NodeJS.ProcessEnv) {
  try {
    const versionPattern = /^[A-Za-z0-9_-]{1,32}$/;
    const active = env.SLASH_SETTINGS_KEY_VERSION ?? '';
    const keys = JSON.parse(env.SLASH_SETTINGS_KEYS ?? '{}') as Record<string, unknown>;
    if (!versionPattern.test(active) || !Object.hasOwn(keys, active) || Array.isArray(keys)) throw new Error();
    for (const [version, encoded] of Object.entries(keys)) {
      if (!versionPattern.test(version) || typeof encoded !== 'string') throw new Error();
      const key = Buffer.from(encoded, 'base64');
      if (key.length !== 32 || key.toString('base64') !== encoded || new Set(key).size < 16) throw new Error();
    }
  } catch {
    throw new Error('The production Settings key ring and active version are invalid.');
  }
}
