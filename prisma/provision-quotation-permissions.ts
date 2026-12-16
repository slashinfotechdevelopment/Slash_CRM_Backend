import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '../src/generated/prisma/client';
import { quotationPermissions } from '../src/modules/quotations/constants/quotation-permissions.constants';

const migration = '20261128160000_add_quotation_core';

async function main() {
  const [mode, name] = process.argv.slice(2);
  const uri = new URL(process.env.SLASH_QUOTATION_PROVISION_DATABASE_URL ?? '');
  if (mode !== '--isolated' || !/^slash_legacy_test_phase101_(?:fresh|upgrade)_[a-f0-9]{10}$/.test(name) ||
      uri.pathname !== '/' + name || !['localhost', '127.0.0.1'].includes(uri.hostname) ||
      uri.protocol !== 'mysql:' || Number(uri.port || 3306) !== 3306 || uri.hash || uri.search)
    throw new Error('Provide an explicit Phase 10.1 isolated database.');
  const db = new PrismaClient({ adapter: new PrismaMariaDb(uri.toString()) });
  try {
    const [identity] = await db.$queryRaw<Array<{ db: string; port: number }>>`SELECT DATABASE() db, @@port port`;
    const rows = await db.$queryRaw<Array<{ checksum: string }>>`
      SELECT checksum FROM _prisma_migrations
      WHERE migration_name = ${migration} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    const checksum = createHash('sha256').update(readFileSync('prisma/migrations/' + migration + '/migration.sql')).digest('hex');
    if (identity?.db !== name || Number(identity.port) !== 3306 || rows.length !== 1 || rows[0].checksum !== checksum)
      throw new Error('Quotation migration checksum or target mismatch.');
    const result = await db.permission.createMany({ skipDuplicates: true,
      data: Object.values(quotationPermissions).map(code => ({
        code, module: 'quotations', action: code.slice(11), name: code.slice(11).replaceAll('_', ' '),
      })) });
    console.log(result.count + ' quotation permission definitions created.');
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => { console.error('Quotation permission provisioning failed.'); process.exitCode = 1; });
