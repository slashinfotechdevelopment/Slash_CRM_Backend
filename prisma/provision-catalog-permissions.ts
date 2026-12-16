import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../src/generated/prisma/client';
import { catalogPermissions } from '../src/modules/catalog/services/catalog-access.service';

const foundationDefinitions = {
  [catalogPermissions.view]: 'View catalog records',
  [catalogPermissions.select]: 'Select active catalog records',
  [catalogPermissions.categories]: 'Manage service categories',
  [catalogPermissions.technologies]: 'Manage technology categories',
  [catalogPermissions.development]: 'Manage development offerings',
  [catalogPermissions.archive]: 'Archive catalog records',
  [catalogPermissions.restore]: 'Restore catalog records',
  [catalogPermissions.archivedView]: 'View archived catalog records',
};

const courseDefinitions = {
  [catalogPermissions.courses]: 'Manage courses',
  [catalogPermissions.coursePlans]: 'Manage course plans',
  [catalogPermissions.courseSyllabus]: 'Manage course syllabus',
};

const internshipDefinitions = {
  [catalogPermissions.internships]: 'Manage internships',
  [catalogPermissions.internshipPlans]: 'Manage internship plans',
  [catalogPermissions.media]: 'Manage catalog attachments',
};

const assignmentDefinitions = {
  [catalogPermissions.assignTrainers]: 'Assign trainers to catalog offerings',
  [catalogPermissions.assignMentors]: 'Assign mentors to catalog offerings',
};

async function main() {
  const phase = process.argv[4];
  const definitions =
    phase === '--trainer-mentor' ? assignmentDefinitions : phase === '--internship-catalog' ? internshipDefinitions : phase === '--course-catalog' ? courseDefinitions : foundationDefinitions;
  const url = new URL(process.env.SLASH_CATALOG_PROVISION_DATABASE_URL ?? '');
  const name = decodeURIComponent(url.pathname.slice(1));
  const target = url.hostname + ':' + (url.port || '3306') + '/' + name;
  if (
    url.protocol !== 'mysql:' ||
    !/^[a-z0-9_]+$/i.test(name) ||
    process.argv[2] !== '--target' ||
    process.argv[3] !== target ||
    (['--internship-catalog', '--trainer-mentor'].includes(phase) && (
      !['localhost', '127.0.0.1'].includes(url.hostname) || Number(url.port || 3306) !== 3306 ||
      target !== 'localhost:3306/slash_infotech_crm' && !/^slash_(?:legacy|catalog|course|internship|assignment)_test_[a-z0-9_]+$/.test(name)
    )) ||
    (process.argv.length !== 4 &&
      !(process.argv.length === 5 && ['--course-catalog', '--internship-catalog', '--trainer-mentor'].includes(phase)))
  ) {
    throw new Error('Target mismatch');
  }
  const prisma = new PrismaClient({
    adapter: new PrismaMariaDb(url.toString()),
  });
  try {
    const [identity] = await prisma.$queryRaw<
      { name: string; port: number }[]
    >`SELECT DATABASE() as name, @@port AS port`;
    if (identity?.name !== name)
      throw new Error('Server selected a different database');
    const data = Object.entries(definitions).map(([code, name]) => ({
      code,
      module: 'catalog',
      action: code.slice('catalog.'.length),
      name,
    }));
    const result = await prisma.permission.createMany({
      data,
      skipDuplicates: true,
    });
    const total = await prisma.permission.count({
      where: { code: { in: data.map(({ code }) => code) } },
    });
    if (total !== data.length)
      throw new Error('Catalog permission verification failed');
    console.log(
      `Catalog permissions on ${target}: ${result.count} created, ${total - result.count} already present.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const code =
    typeof error === 'object' && error && 'code' in error
      ? String(error.code)
      : 'CHECK_FAILED';
  console.error(
    `Catalog provisioning stopped (${code}). Check the explicit target and connection configuration.`,
  );
  process.exitCode = 1;
});
