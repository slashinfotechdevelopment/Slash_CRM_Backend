import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../src/generated/prisma/client';

const adapter = new PrismaMariaDb({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'slash_infotech_crm',
});
const prisma = new PrismaClient({ adapter });

async function run() {
  const userTypes = await prisma.userType.count();
  const users = await prisma.user.count();
  const roles = await prisma.role.count();
  const permissions = await prisma.permission.count();
  const rolePermissions = await prisma.rolePermission.count();
  const departments = await prisma.department.count();
  const sequences = await prisma.userCodeSequence.count();
  console.log('DB Counts:', { userTypes, users, roles, permissions, rolePermissions, departments, sequences });
}

run()
  .catch(console.error)
  .finally(() => prisma.$disconnect());

