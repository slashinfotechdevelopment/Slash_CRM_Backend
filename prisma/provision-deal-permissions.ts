import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../src/generated/prisma/client';
import { dealPermissions } from '../src/modules/deals/constants/deal-permissions.constants';

async function main() {
  const development = process.argv[2] === '--development';
  const url = new URL((development ? process.env.SLASH_DEAL_PROVISION_DATABASE_URL : process.env.SLASH_DEAL_TEST_DATABASE_URL) ?? '');
  const name = url.pathname.slice(1);
  if (url.protocol !== 'mysql:' || !['localhost', '127.0.0.1'].includes(url.hostname) ||
    Number(url.port || 3306) !== 3306 || url.search || url.hash ||
    !(development ? url.hostname === 'localhost' && name === 'slash_infotech_crm' &&
      process.argv.length === 4 && process.argv[3] === 'localhost:3306/slash_infotech_crm' :
      /^slash_legacy_test_deals[a-z0-9_]+$/.test(name) && process.argv.length === 3 && process.argv[2] === name))
    throw new Error('An explicit Deal provisioning target is required.');
  const db = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
  try {
    const [actual] = await db.$queryRaw<{ name: string }[]>`SELECT DATABASE() name`;
    if (actual?.name !== name) throw new Error('Deal provisioning target mismatch.');
    const result = await db.permission.createMany({ data: Object.values(dealPermissions).map(code => ({
      code, module: 'deals', action: code.slice(6), name: code.slice(6).replaceAll('_', ' ') + ' deals',
    })), skipDuplicates: true });
    console.log(result.count + ' Deal permissions created.');
  } finally { await db.$disconnect(); }
}

main().catch(() => { console.error('Deal permission provisioning failed.'); process.exitCode = 1; });
