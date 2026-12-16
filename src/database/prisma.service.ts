import {
  Injectable,
  OnModuleInit,
  OnApplicationShutdown,
} from '@nestjs/common';

import { readFileSync } from 'node:fs';
import { integerSetting } from '../common/config/production-runtime.config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnApplicationShutdown
{
  constructor() {
    const env = process.env;
    const production = env.NODE_ENV === 'production';
    let tls: { ca: Buffer; rejectUnauthorized: true } | undefined;
    if (production) {
      try { tls = { ca: readFileSync(env.DB_TLS_CA_FILE ?? ''), rejectUnauthorized: true }; }
      catch { throw new Error('Invalid DB_TLS_CA_FILE.'); }
    }
    const adapter = new PrismaMariaDb({
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'slash_infotech_crm',
      connectionLimit: production ? integerSetting(env, 'DB_CONNECTION_LIMIT', 10, 1, 100) : 10,
      allowPublicKeyRetrieval: !production,
      ssl: tls,
      connectTimeout: production ? integerSetting(env, 'DB_CONNECT_TIMEOUT_MS', 5000, 1000, 30_000) : 10000,
      acquireTimeout: production ? integerSetting(env, 'DB_ACQUIRE_TIMEOUT_MS', 5000, 1000, 30_000) : 10000,
      socketTimeout: production ? integerSetting(env, 'DB_SOCKET_TIMEOUT_MS', 65_000, 20_000, 120_000) : undefined,
    });

    super({ adapter });
  }

  async onModuleInit() {
    const env = process.env;
    const timeout = integerSetting(env, 'DB_STARTUP_TIMEOUT_MS', env.NODE_ENV === 'production' ? 15_000 : 20_000, 3000, 60_000);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('MySQL startup connection deadline exceeded.')), timeout);
      });
      const probe = this.$connect().then(() => this.$queryRaw`SELECT 1`);
      await Promise.race([probe, deadline]);
      console.log('MySQL database connected successfully');
    } catch (error) {
      if (env.NODE_ENV !== 'production') throw error;
      throw new Error('MySQL database connection failed.');
    } finally {
      clearTimeout(timer);
    }
  }

  async onApplicationShutdown() {
    await this.$disconnect();
  }
}