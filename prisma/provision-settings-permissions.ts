import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PrismaClient } from '../src/generated/prisma/client';
import { documentPermissions } from '../src/modules/settings/documents/constants/document-permissions.constants';
import { settingsPermissions } from '../src/modules/settings/constants/settings-permissions.constants';

async function main() {
  const [mode, target] = process.argv.slice(2);
  const documents = mode === '--isolated-documents' || mode === '--development-documents';
  const migration = documents ? '20261128130000_add_document_settings' : '20261128120000_add_organization_settings';
  const url = new URL(process.env.SLASH_SETTINGS_PROVISION_DATABASE_URL ?? '');
  const name = url.pathname.slice(1);
  const approved = mode === '--isolated' || mode === '--isolated-documents'
    ? (documents ? /^slash_legacy_test_phase92_(fresh|upgrade)_[a-f0-9]{10}$/ :
      /^slash_legacy_test_phase9[12]_(fresh|upgrade)_[a-f0-9]{10}$/).test(name) && name === target
    : (mode === '--development' || mode === '--development-documents') && url.hostname === 'localhost' && name === 'slash_infotech_crm' &&
      target === 'localhost:3306/slash_infotech_crm';
  if (!approved || url.protocol !== 'mysql:' || !['localhost', '127.0.0.1'].includes(url.hostname) ||
    Number(url.port || 3306) !== 3306 || url.search || url.hash)
    throw new Error('Provide an explicit verified Settings provisioning target.');
  const db = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
  try {
    const [actual] = await db.$queryRaw<Array<{ name: string; port: number }>>`SELECT DATABASE() name, @@port port`;
    const ready = await db.$queryRaw<Array<{ checksum: string }>>`
      SELECT checksum FROM _prisma_migrations
      WHERE migration_name=${migration} AND finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    const checksum = createHash('sha256').update(readFileSync('prisma/migrations/' + migration + '/migration.sql')).digest('hex');
    if (actual?.name !== name || Number(actual.port) !== 3306 || ready.length !== 1 || ready[0].checksum !== checksum)
      throw new Error('Settings provisioning target or migration mismatch.');
    const result = await db.permission.createMany({
      data: Object.values(documents ? documentPermissions : settingsPermissions).map(code => ({
        code, module: 'settings', action: code.slice(9), name: code.slice(9).replaceAll('.', ' '),
      })),
      skipDuplicates: true,
    });
    console.log(result.count + ' Settings permission definitions created.');
  } finally { await db.$disconnect(); }
}

main().catch(() => { console.error('Settings permission provisioning failed.'); process.exitCode = 1; });
