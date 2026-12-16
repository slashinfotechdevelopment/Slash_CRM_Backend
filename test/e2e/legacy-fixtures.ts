import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import {
  DataScope,
  PrismaClient,
  type Prisma,
} from '../../src/generated/prisma/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const { testTarget, verifyMigrated } = require('./database.cjs') as {
  testTarget: (url: string | undefined, kind: 'legacy') => { database: string };
  verifyMigrated: (
    target: { database: string },
    project: string,
  ) => Promise<{ migrations: number }>;
};

interface ReferenceData {
  roles: Prisma.RoleCreateManyInput[];
  permissions: Prisma.PermissionCreateManyInput[];
  departments: Prisma.DepartmentCreateManyInput[];
  rolePermissionMap: Record<string, string[]>;
}

const fixtureAccounts = [
  {
    code: 'SA001',
    type: 'SUPER_ADMIN',
    role: 'SUPER_ADMIN',
    department: 'MANAGEMENT',
  },
  { code: 'A001', type: 'EMPLOYEE', role: 'ADMIN', department: 'MANAGEMENT' },
  {
    code: 'EMP001',
    type: 'EMPLOYEE',
    role: 'DEVELOPER',
    department: 'DEVELOPMENT',
    inactive: true,
  },
  {
    code: 'EMP027',
    type: 'EMPLOYEE',
    role: 'PROJECT_MANAGER',
    department: 'DEVELOPMENT',
  },
  {
    code: 'EMP030',
    type: 'EMPLOYEE',
    role: 'DEVELOPER',
    department: 'DEVELOPMENT',
  },
  {
    code: 'EMP033',
    type: 'EMPLOYEE',
    role: 'DEVELOPER',
    department: 'DEVELOPMENT',
  },
  { code: 'EMP037', type: 'EMPLOYEE', role: 'HR', department: 'HR' },
  { code: 'EMP040', type: 'EMPLOYEE', role: 'SALES', department: 'SALES' },
  {
    code: 'EMP043',
    type: 'EMPLOYEE',
    role: 'ACCOUNTS',
    department: 'ACCOUNTS',
  },
  { code: 'EMP046', type: 'EMPLOYEE', role: 'SUPPORT', department: 'SUPPORT' },
  { code: 'CLI001', type: 'CLIENT' },
] as const;

function fixtureScope(role: string): DataScope {
  if (role === 'PROJECT_MANAGER') return DataScope.DEPARTMENT;
  if (['DEVELOPER', 'SALES', 'ACCOUNTS', 'SUPPORT'].includes(role))
    return DataScope.OWN;
  return DataScope.ALL;
}

async function loadReferenceData(client: Prisma.TransactionClient) {
  const reference = JSON.parse(
    readFileSync(join(__dirname, 'reference-data.json'), 'utf8'),
  ) as ReferenceData;
  await client.userType.createMany({
    data: [
      { code: 'SUPER_ADMIN', name: 'Super Admin', isSystem: true },
      { code: 'EMPLOYEE', name: 'Employee', isSystem: true },
    ],
  });
  await client.role.createMany({ data: reference.roles });
  await client.permission.createMany({
    data: reference.permissions.filter(permission => permission.code !== 'clients.manage_login'),
    skipDuplicates: true,
  });
  await client.department.createMany({ data: reference.departments });
  const roles = new Map(
    (await client.role.findMany()).map((row) => [row.code, row.id]),
  );
  const permissions = new Map(
    (await client.permission.findMany()).map((row) => [row.code, row.id]),
  );
  // Replay inserts these definitions before fixtures create the roles.
  for (const role of ['SUPER_ADMIN', 'ADMIN', 'SALES']) {
    const codes = reference.rolePermissionMap[role];
    const leadGrants =
      role === 'SALES'
        ? ['leads.export', 'leads.import']
        : ['leads.restore', 'leads.export', 'leads.import'];
    reference.rolePermissionMap[role] = [...new Set(codes.concat(leadGrants))];
  }
  await client.rolePermission.createMany({
    data: Object.entries(reference.rolePermissionMap).flatMap(([role, codes]) =>
      codes.filter(code => code !== 'clients.manage_login').map((code) => {
        const roleId = roles.get(role);
        const permissionId = permissions.get(code);
        if (!roleId || !permissionId)
          throw new Error('Invalid role permission fixture reference.');
        return { roleId, permissionId, dataScope: fixtureScope(role) };
      }),
    ),
  });
}

async function loadAccounts(client: Prisma.TransactionClient) {
  const verifiedAt = new Date('2025-01-01T00:00:00.000Z');
  for (const identity of fixtureAccounts) {
    const user = await client.user.create({
      data: {
        userCode: identity.code,
        name: 'Test ' + identity.code,
        email: identity.code.toLowerCase() + '@example.invalid',
        emailVerifiedAt: verifiedAt,
        ...(identity.type === 'CLIENT' ? {
          status: 'INACTIVE', deletedAt: verifiedAt, authenticationRetiredAt: verifiedAt,
        } : { status: 'inactive' in identity ? 'INACTIVE' : 'ACTIVE', userType: { connect: { code: identity.type } } }),
      },
    });
    if ('role' in identity) {
      const role = await client.role.findUniqueOrThrow({
        where: { code: identity.role },
      });
      const department = await client.department.findUniqueOrThrow({
        where: { code: identity.department },
      });
      await client.userRole.create({
        data: { userId: user.id, roleId: role.id },
      });
      await client.userDepartment.create({
        data: { userId: user.id, departmentId: department.id, isPrimary: true },
      });
    }
    if (identity.type === 'EMPLOYEE') {
      await client.employeeProfile.create({
        data: { userId: user.id, designation: 'Test employee' },
      });
    }
    if (identity.type === 'CLIENT') {
      await client.legacyClientProfileArchive.create({
        data: { id: user.id, userId: user.id, companyName: 'Synthetic retained profile', createdAt: verifiedAt, updatedAt: verifiedAt },
      });
    }
  }
  await client.userCodeSequence.createMany({
    data: [
      { userTypeCode: 'SUPER_ADMIN', prefix: 'SA', lastNumber: 1 },
      { userTypeCode: 'EMPLOYEE', prefix: 'EMP', lastNumber: 46 },
      { userTypeCode: 'CLIENT', prefix: 'CLI', lastNumber: 1, retiredAt: verifiedAt },
    ],
  });
  await client.pipelineStage.upsert({
    where: { code: 'NEW' },
    update: {},
    create: { code: 'NEW', name: 'New', isDefault: true },
  });
}

async function seed() {
  const url = process.env.SLASH_E2E_DATABASE_URL;
  const target = testTarget(url, 'legacy');
  const { migrations } = await verifyMigrated(target, process.cwd());
  const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url!) });
  try {
    const [actual] = await prisma.$queryRawUnsafe<{ name: string }[]>(
      'SELECT DATABASE() name',
    );
    if (actual?.name !== target.database)
      throw new Error('Unexpected fixture target.');
    await prisma.$transaction(
      async (client) => {
        const counts = await Promise.all([
          client.user.count(),
          client.userType.count(),
          client.role.count(),

          client.department.count(),
        ]);
        if (counts.some(Boolean))
          throw new Error(
            'Fixtures require a freshly migrated isolated database.',
          );
        await loadReferenceData(client);
        await loadAccounts(client);
      },
      { timeout: 20000 },
    );
    console.log(
      'Loaded deterministic test accounts and permissions into',
      target.database,
      'with',
      migrations,
      'migrations.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error) => {
  console.error(
    String(error.message).replace(/(?:mysql|mariadb):\/\/\S+/gi, '[redacted]'),
  );
  process.exitCode = 1;
});
