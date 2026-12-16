import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

const requiredCredentials = ['JWT_SECRET', 'OTP_HMAC_SECRET', 'SLASH_SETTINGS_KEYS',
  'DB_PASSWORD', 'SMTP_PASSWORD'] as const;

export function loadProductionCredentials(env: NodeJS.ProcessEnv) {
  const directory = env.CREDENTIALS_DIRECTORY;
  if (!directory || !isAbsolute(directory)) throw new Error('An absolute CREDENTIALS_DIRECTORY is required.');
  const values: NodeJS.ProcessEnv = {};
  for (const name of requiredCredentials) {
    if (env[name] !== undefined) throw new Error(name + ' must be provisioned as a service credential.');
    let descriptor: number | undefined;
    try {
      descriptor = openSync(join(directory, name), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const file = fstatSync(descriptor);
      if (!file.isFile() || file.size < 1 || file.size > 16_384 ||
          (process.platform !== 'win32' && (file.mode & 0o077) !== 0)) throw new Error();
      const value = readFileSync(descriptor, 'utf8').replace(/\r?\n$/, '');
      if (!value || /[\0\r\n\uFFFD]/.test(value)) throw new Error();
      values[name] = value;
    } catch {
      throw new Error('Missing or invalid service credential ' + name + '.');
    } finally {
      if (descriptor !== undefined) closeSync(descriptor);
    }
  }
  Object.assign(env, values);
}
