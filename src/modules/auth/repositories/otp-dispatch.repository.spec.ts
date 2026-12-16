import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { OtpDispatchRepository } from './otp-dispatch.repository';

it('recovers an encrypted queued intent after restart and cannot read it with the next OTP key', async () => {
  const root = await mkdtemp(join(tmpdir(), 'slash-otp-dispatch-'));
  const key = randomBytes(32).toString('hex');
  const config = (otp: string) => new ConfigService({ SLASH_OTP_QUEUE_ROOT: root, OTP_HMAC_SECRET: otp });
  try {
    const writer = new OtpDispatchRepository(config(key));
    const email = 'otp-storage-fixture@example.invalid';
    await writer.enqueue({ email, purpose: 'LOGIN' });
    const files = await readdir(root);
    expect(files).toHaveLength(1);
    expect((await readFile(join(root, files[0]))).includes(Buffer.from(email))).toBe(false);
    const restarted = new OtpDispatchRepository(config(key));
    const jobs = await restarted.claim(4);
    expect(jobs).toHaveLength(1);
    expect((await restarted.read(jobs[0]))?.request).toEqual({ email, purpose: 'LOGIN' });
    expect(await new OtpDispatchRepository(config(randomBytes(32).toString('hex'))).read(jobs[0])).toBeNull();
    expect(await writer.claim(1)).toEqual([]);
    await restarted.finish(jobs[0]);
    expect(await readdir(root)).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('reclaims a stale lease and prevents its prior owner from removing the replacement', async () => {
  const root = await mkdtemp(join(tmpdir(), 'slash-otp-lease-'));
  const config = new ConfigService({ SLASH_OTP_QUEUE_ROOT: root, OTP_HMAC_SECRET: randomBytes(32).toString('hex') });
  const first = new OtpDispatchRepository(config);
  const replacement = new OtpDispatchRepository(config);
  const clock = jest.spyOn(Date, 'now');
  try {
    const now = Date.now();
    await first.enqueue({ email: 'otp-lease-fixture@example.invalid', purpose: 'LOGIN' });
    const [originalLease] = await first.claim(1);
    expect(await replacement.claim(1)).toEqual([]);
    clock.mockReturnValue(now + 16_000);
    const [newLease] = await replacement.claim(1);
    expect(newLease.id).toBe(originalLease.id);
    expect(newLease.file).not.toBe(originalLease.file);
    await expect(first.finish(originalLease)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await replacement.read(newLease)).not.toBeNull();
    await replacement.finish(newLease);
  } finally {
    clock.mockRestore();
    await rm(root, { recursive: true, force: true });
  }
});
