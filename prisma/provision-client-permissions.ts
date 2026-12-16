import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../src/generated/prisma/client';
import { clientPermissions } from '../src/modules/clients/constants/client-permissions.constants';

async function main() {
  const development = process.argv[2] === '--development';
  const url = new URL((development ? process.env.SLASH_CLIENT_PROVISION_DATABASE_URL : process.env.SLASH_CLIENT_TEST_DATABASE_URL) ?? '');
  const name = url.pathname.slice(1);
  if (url.protocol !== 'mysql:' || !['localhost', '127.0.0.1'].includes(url.hostname) ||
    Number(url.port || 3306) !== 3306 ||
    !(development
      ? url.hostname === 'localhost' && name === 'slash_infotech_crm' && process.argv.length === 4 &&
        process.argv[3] === 'localhost:3306/slash_infotech_crm'
      : /^slash_legacy_test_clients_[a-z0-9_]+$/.test(name) && process.argv.length === 3 && process.argv[2] === name))
    throw new Error('Explicit client provisioning target required.');
  const db = new PrismaClient({ adapter: new PrismaMariaDb(url.toString()) });
  try {
    const [actual] = await db.$queryRaw<{ name: string }[]>`SELECT DATABASE() name`;
    if (actual?.name !== name) throw new Error('Test target mismatch.');
    const data = Object.values(clientPermissions).map((code) => ({
      code, module: 'clients', action: code.slice(8), name: code.slice(8).replaceAll('_', ' ') + ' clients',
    }));
    const result = await db.permission.createMany({ data, skipDuplicates: true });
    console.log(result.count + ' client permissions created.');
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => { console.error('Client permission provisioning failed.'); process.exitCode = 1; });
