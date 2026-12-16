import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../src/generated/prisma/client';

const adapter = new PrismaMariaDb({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '2026',
  database: process.env.DB_NAME || 'slash_infotech_crm',
  connectionLimit: 10,
});

const prisma = new PrismaClient({ adapter });

async function verifyAllCounts() {
  console.log('============================================================');
  console.log('   SLASH CRM - COMPLETE POST-SEED DATABASE AUDIT');
  console.log('============================================================\n');

  const tables = await prisma.$queryRaw<Array<{ TABLE_NAME: string }>>`
    SELECT TABLE_NAME 
    FROM information_schema.tables 
    WHERE table_schema = DATABASE() 
    ORDER BY TABLE_NAME ASC
  `;

  console.log(`Auditing all ${tables.length} tables in database...\n`);

  const results: Record<string, number> = {};
  for (const t of tables) {
    const tableName = t.TABLE_NAME;
    const countRes = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(`SELECT COUNT(*) as count FROM \`${tableName}\``);
    results[tableName] = Number(countRes[0].count);
  }

  console.table(
    Object.entries(results).map(([table, count]) => ({
      'Table Name': table,
      'Row Count': count,
    }))
  );

  // Check super admin specifically
  const sa = await prisma.user.findUnique({
    where: { id: 'cmw0kg0jy00015ouzplsxesaz' },
    include: {
      userType: true,
      userRoles: { include: { role: true } },
      departments: { include: { department: true } },
      employeeProfile: true,
    },
  });

  console.log('\n--- SUPER ADMIN VALIDATION ---');
  console.log(`ID: ${sa?.id}`);
  console.log(`UserCode: ${sa?.userCode}`);
  console.log(`Name: ${sa?.name}`);
  console.log(`Email: ${sa?.email}`);
  console.log(`Status: ${sa?.status}`);
  console.log(`UserType: ${sa?.userType?.code}`);
  console.log(`Department: ${sa?.departments.map(d => d.department.code).join(', ')}`);
  console.log(`Roles: ${sa?.userRoles.map(r => r.role.code).join(', ')}`);
  console.log(`Designation: ${sa?.employeeProfile?.designation}`);

  // Check active timer
  const activeTimer = await prisma.taskTimeEntry.findFirst({
    where: { status: 'RUNNING' },
    include: { user: true, task: true },
  });
  console.log('\n--- ACTIVE RUNNING TIMER VALIDATION ---');
  console.log(`Task: ${activeTimer?.task.taskCode} - ${activeTimer?.task.title}`);
  console.log(`User: ${activeTimer?.user.userCode} - ${activeTimer?.user.name}`);
  console.log(`Started At: ${activeTimer?.startedAt}`);
  console.log(`Status: ${activeTimer?.status}`);

  // Check sequence counters
  const userSeq = await prisma.userCodeSequence.findMany();
  const taskSeq = await prisma.taskCodeSequence.findMany();
  console.log('\n--- SEQUENCE COUNTERS ---');
  console.log('User Code Sequences:', userSeq);
  console.log('Task Code Sequences:', taskSeq);

  // Check attendance distribution
  const attDistribution = await prisma.$queryRaw<Array<{ status: string; count: bigint }>>`
    SELECT status, COUNT(*) as count 
    FROM attendance_records 
    GROUP BY status
  `;
  console.log('\n--- ATTENDANCE STATUS DISTRIBUTION ---');
  console.table(attDistribution.map(d => ({ Status: d.status, Count: Number(d.count) })));
}

verifyAllCounts()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
