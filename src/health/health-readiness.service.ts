import { Injectable } from '@nestjs/common';
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { createConnection, type Socket } from 'node:net';
import { PrismaService } from '../database/prisma.service';

function scannerReady() {
  return new Promise<void>((resolve, reject) => {
    let socket: Socket;
    const finish = (ready: boolean) => {
      socket.destroy();
      if (ready) resolve();
      else reject(new Error('Scanner unavailable.'));
    };
    socket = createConnection({
      host: process.env.CLAMAV_HOST || '127.0.0.1',
      port: Number(process.env.CLAMAV_PORT || 3310),
    }, () => socket.write('zPING\0'));
    let reply = '';
    socket.setTimeout(750);
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.once('end', () => finish(false));
    socket.on('data', bytes => {
      reply += bytes.toString('ascii');
      if (!'PONG\0'.startsWith(reply)) finish(false);
      else if (reply === 'PONG\0') finish(true);
    });
  });
}

@Injectable()
export class HealthReadinessService {
  private draining = false;
  private probe?: Promise<boolean>;
  private recent?: { ready: boolean; until: number };

  constructor(private readonly prisma: PrismaService) {}

  beginDrain() { this.draining = true; }
  get unavailable() { return this.draining; }

  async ready() {
    if (this.draining) return false;
    if (this.recent && Date.now() < this.recent.until) return this.recent.ready;
    const probe = this.probe ??= this.check().then(ready => {
      this.recent = { ready, until: Date.now() + 2000 };
      return ready;
    }).finally(() => { this.probe = undefined; });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), 1500); });
      return await Promise.race([probe, deadline]) && !this.draining;
    } finally {
      clearTimeout(timer);
    }
  }

  private async check() {
    try {
      const operations: Array<Promise<unknown>> = [this.prisma.$queryRaw`SELECT 1`];
      if (process.env.NODE_ENV === 'production') {
        const paths = [process.env.STORAGE_LOCAL_ROOT, process.env.SLASH_OTP_QUEUE_ROOT];
        const mode = constants.R_OK | constants.W_OK | constants.X_OK;
        for (const path of paths) operations.push(access(path ?? '', mode));
        operations.push(scannerReady());
      }
      // Keep a single probe active even when a caller's deadline or another check fails.
      return (await Promise.allSettled(operations)).every(result => result.status === 'fulfilled');
    } catch {
      return false;
    }
  }
}
