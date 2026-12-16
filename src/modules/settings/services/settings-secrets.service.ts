import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

@Injectable()
export class SettingsSecretsService {
  private key(version: string): Buffer {
    try {
      const config = JSON.parse(process.env.SLASH_SETTINGS_KEYS ?? '{}') as Record<string, unknown>;
      const encoded = Object.hasOwn(config, version) ? config[version] : undefined;
      if (typeof encoded === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
        const key = Buffer.from(encoded, 'base64');
        if (key.length === 32) return key;
      }
    } catch { /* Keep configuration details out of error logs. */ }
    throw new ServiceUnavailableException('Settings encryption is unavailable.');
  }

  supportNotificationToken(ticketId: string, contactId: string) {
    const version = process.env.SLASH_SETTINGS_KEY_VERSION ?? '';
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(version)) throw new ServiceUnavailableException('Settings encryption is unavailable.');
    return createHmac('sha256', this.key(version))
      .update(JSON.stringify(['slash-support-notification-tracking-v1', ticketId, contactId])).digest('base64url');
  }

  seal(value: string, binding: string) {
    const version = process.env.SLASH_SETTINGS_KEY_VERSION ?? '';
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(version))
      throw new ServiceUnavailableException('Settings encryption is unavailable.');
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(version), nonce);
    cipher.setAAD(Buffer.from(binding));
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [version, nonce.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join('.');
  }

  // Internal only. Document generation must authorize the caller before resolving a secret.
  open(envelope: string, binding: string) {
    try {
      const [version, nonce, tag, value] = envelope.split('.');
      const decipher = createDecipheriv('aes-256-gcm', this.key(version), Buffer.from(nonce, 'base64'));
      decipher.setAAD(Buffer.from(binding));
      decipher.setAuthTag(Buffer.from(tag, 'base64'));
      return Buffer.concat([decipher.update(Buffer.from(value, 'base64')), decipher.final()]).toString('utf8');
    } catch {
      throw new ServiceUnavailableException('Settings encryption is unavailable.');
    }
  }
}
