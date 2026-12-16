import assert from 'node:assert/strict';
import type { PrismaService } from '../src/database/prisma.service';
import { Prisma } from '../src/generated/prisma/client';

const { testTarget } = require('./e2e/database.cjs');

export function optionalPaymentCase(name: string, operation: () => Promise<void>) {
  const register = process.env.SLASH_E2E_APPROVED_OPTIONAL_PAYMENTS === 'true' ? it : it.skip;
  register(name, operation);
}

export async function withOptionalPaymentPolicy(db: PrismaService, run: () => Promise<void>) {
  assert.equal(process.env.NODE_ENV, 'test');
  assert.equal(process.env.SLASH_E2E_APPROVED_OPTIONAL_PAYMENTS, 'true');
  const target = testTarget(process.env.SLASH_E2E_DATABASE_URL, 'legacy');
  const [actual] = await db.$queryRaw<Array<{ name: string }>>`SELECT DATABASE() AS name`;
  assert.equal(actual.name, target.database);
  const before = await db.paymentPolicy.findUniqueOrThrow({ where: { id: 1 }, select: { configuration: true } });
  try {
    await run();
  } finally {
    await db.paymentPolicy.update({ where: { id: 1 }, data: {
      configuration: before.configuration === null ? Prisma.JsonNull : before.configuration,
    } });
  }
}
