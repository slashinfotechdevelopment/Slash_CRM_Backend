import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, stat, unlink, utimes } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OtpPurpose } from '../../../generated/prisma/enums';

export type OtpDispatch = { email: string; purpose?: OtpPurpose; ipAddress?: string; userAgent?: string };
const jobName = /^([a-f0-9]{30})\.(\d{13})\.(ready|leased)$/;
const leaseMilliseconds = 15_000;

@Injectable()
export class OtpDispatchRepository {
  constructor(private readonly config: ConfigService) {}

  private directory() {
    return resolve(this.config.get<string>('SLASH_OTP_QUEUE_ROOT') || 'storage/otp-queue');
  }

  private key() {
    return createHmac('sha256', Buffer.from(this.config.getOrThrow<string>('OTP_HMAC_SECRET'), 'hex'))
      .update('slash-crm/auth/otp-dispatch/v1').digest();
  }

  async enqueue(request: OtpDispatch) {
    const directory = this.directory();
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const id = randomBytes(15).toString('hex');
    const now = Date.now();
    const temporary = join(directory, id + '.tmp');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    cipher.setAAD(Buffer.from(id));
    const body = Buffer.concat([cipher.update(JSON.stringify({ request, queuedAt: now })), cipher.final()]);
    try {
      const file = await open(temporary, 'wx', 0o600);
      try {
        await file.writeFile(Buffer.concat([iv, cipher.getAuthTag(), body]));
        await file.sync();
      } finally { await file.close(); }
      await rename(temporary, join(directory, id + '.' + now + '.ready'));
    } catch (error) {
      await unlink(temporary).catch(() => {});
      throw error;
    }
  }

  async claim(limit: number) {
    const directory = this.directory();
    const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const now = Date.now();
    const jobs: Array<{ id: string; file: string }> = [];
    for (const file of files.sort()) {
      const match = jobName.exec(file);
      if (!match || Number(match[2]) > now) continue;
      if (match[3] === 'leased') {
        const modified = await stat(join(directory, file)).catch((error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') return null;
          throw error;
        });
        if (!modified || Math.max(Number(match[2]), modified.mtimeMs) + leaseMilliseconds > now) continue;
      }
      const id = match[1];
      const lease = join(directory, id + '.' + now + '.leased');
      try {
        await rename(join(directory, file), lease);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw error;
      }
      jobs.push({ id, file: lease });
      if (jobs.length === limit) break;
    }
    return jobs;
  }

  async read(job: { id: string; file: string }): Promise<{ request: OtpDispatch; queuedAt: number } | null> {
    const bytes = await readFile(job.file);
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key(), bytes.subarray(0, 12));
      decipher.setAAD(Buffer.from(job.id));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'));
    } catch {
      return null;
    }
  }

  async withLease(job: { file: string }, process: () => Promise<void>) {
    const heartbeat = setInterval(() => {
      const now = new Date();
      void utimes(job.file, now, now).catch(() => {});
    }, 3000);
    heartbeat.unref();
    try { await process(); }
    finally { clearInterval(heartbeat); }
  }

  finish(job: { file: string }) {
    return unlink(job.file);
  }

  async retry(job: { id: string; file: string }, queuedAt: number) {
    const now = Date.now();
    const age = Math.max(0, now - queuedAt);
    const delay = 4000 * 2 ** Math.min(2, Math.floor(age / 12_000));
    const due = now + delay;
    if (due >= queuedAt + 90_000) {
      await this.finish(job);
      return false;
    }
    await rename(job.file, join(this.directory(), job.id + '.' + due + '.ready'));
    return true;
  }
}
