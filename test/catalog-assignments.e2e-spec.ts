import { randomUUID } from 'node:crypto';
import { AuditService } from '../src/common/audit/audit.service';
import { RecordStatus } from '../src/generated/prisma/enums';
import { catalogPermissions as p } from '../src/modules/catalog/services/catalog-access.service';
import { createPhase83Fixture } from './phase83-fixture';

describe('Course and internship employee assignments with isolated MySQL', () => {
  let f: Awaited<ReturnType<typeof createPhase83Fixture>>;
  beforeAll(async () => { f = await createPhase83Fixture(); });
  afterAll(async () => { await f?.app.close(); });

  async function employee(
    departmentId = f.valid.departmentId,
    options: { status?: RecordStatus; deleted?: boolean; profile?: boolean } = {},
  ) {
    const suffix = randomUUID().slice(0, 8);
    return f.prisma.user.create({
      data: {
        userCode: 'A84' + suffix,
        name: 'Assignment employee ' + suffix,
        email: 'assignment-' + suffix + '@example.invalid',
        emailVerifiedAt: new Date(),
        status: options.status ?? RecordStatus.ACTIVE,
        deletedAt: options.deleted ? new Date() : undefined,
        userType: { connect: { code: 'EMPLOYEE' } },
        departments: { create: { departmentId, isPrimary: true } },
        employeeProfile: options.profile === false ? undefined : { create: {} },
      },
    });
  }

  async function internship() {
    return f.create({ title: 'Assignment internship ' + randomUUID().slice(0, 6) });
  }

  async function course() {
    return (await f.api().post('/api/catalog/courses').send({
      title: 'Assignment course ' + randomUUID().slice(0, 6),
      courseMode: 'HYBRID',
      categoryId: f.valid.categoryId,
      departmentId: f.valid.departmentId,
    }).expect(201)).body.data as { id: string };
  }

  const route = (kind: 'courses' | 'internships', id: string) =>
    `/api/catalog/${kind}/${id}/assignments`;
  const assign = (
    kind: 'courses' | 'internships', offeringId: string,
    responsibility: 'trainers' | 'mentors', employeeId: string,
    fields: Record<string, unknown> = {},
  ) => f.api().post(`${route(kind, offeringId)}/${responsibility}`)
    .send({ employeeId, ...fields });

  it('supports multiple responsibilities and the same employee across offerings', async () => {
    const [first, second, trainer, colleague] = await Promise.all([
      internship(), course(), employee(), employee(),
    ]);
    await assign('internships', first.id, 'trainers', trainer.id, { isPrimary: true }).expect(201);
    await assign('internships', first.id, 'mentors', trainer.id).expect(201);
    await assign('internships', first.id, 'trainers', colleague.id).expect(201);
    await assign('courses', second.id, 'trainers', trainer.id).expect(201);
    const rows = (await f.api().get(route('internships', first.id)).expect(200)).body.data;
    expect(rows.pagination.total).toBe(3);
    expect(rows.items.filter((row: { responsibility: string }) => row.responsibility === 'TRAINER')).toHaveLength(2);
    expect(rows.items.find((row: { employeeId: string }) => row.employeeId === trainer.id)).toMatchObject({ currentlyEligible: true });
  });

  it('rejects duplicate, inactive, archived, missing-profile and wrong-department employees', async () => {
    const offering = await internship();
    const [valid, inactive, archived, missing, outside] = await Promise.all([
      employee(),
      employee(f.valid.departmentId, { status: RecordStatus.INACTIVE }),
      employee(f.valid.departmentId, { deleted: true }),
      employee(f.valid.departmentId, { profile: false }),
      employee(f.other.id),
    ]);
    await assign('internships', offering.id, 'trainers', valid.id).expect(201);
    await assign('internships', offering.id, 'trainers', valid.id).expect(409);
    for (const row of [inactive, archived, missing, outside])
      await assign('internships', offering.id, 'mentors', row.id).expect(400);
    const eligible = (await f.api().get(route('internships', offering.id) + '/eligible')
      .query({ responsibility: 'TRAINER', search: valid.userCode }).expect(200)).body.data;
    expect(eligible.items).toHaveLength(0);
  });

  it('serializes concurrent primary changes and keeps exactly one primary', async () => {
    const offering = await internship();
    const [one, two] = await Promise.all([employee(), employee()]);
    const created = await Promise.all([one, two].map(async (row) =>
      (await assign('internships', offering.id, 'trainers', row.id).expect(201)).body.data));
    const results = await Promise.all(created.map((row: { id: string }) =>
      f.api().patch(`${route('internships', offering.id)}/trainers/${row.id}/primary`)));
    expect(results.every(result => result.status === 200)).toBe(true);
    expect(await f.prisma.offeringEmployee.count({
      where: { offeringId: offering.id, responsibility: 'TRAINER', isPrimary: true, deletedAt: null },
    })).toBe(1);
  });

  it('archives, lists history, restores, and rejects restoration conflicts', async () => {
    const offering = await internship();
    const selected = await employee();
    const created = (await assign('internships', offering.id, 'mentors', selected.id, { isPrimary: true }).expect(201)).body.data;
    const item = `${route('internships', offering.id)}/mentors/${created.id}`;
    await f.api().delete(item).expect(200);
    expect((await f.api().get(route('internships', offering.id)).expect(200)).body.data.pagination.total).toBe(0);
    expect((await f.api().get(route('internships', offering.id) + '/history').expect(200)).body.data.pagination.total).toBe(1);
    await f.api().post(item + '/restore').expect(200);
    await f.api().delete(item).expect(200);
    await assign('internships', offering.id, 'mentors', selected.id).expect(201);
    await f.api().post(item + '/restore').expect(409);
  });

  it('enforces nested ownership, department scope, and explicit DENY', async () => {
    const [inside, outside, selected] = await Promise.all([
      internship(), f.create({ departmentId: f.other.id }), employee(),
    ]);
    await f.grant(f.scoped.id, p.view, 'ALL');
    await f.grant(f.scoped.id, p.assignTrainers, 'DEPARTMENT');
    const scoped = (id: string) => f.api(f.scoped.token)
      .post(`${route('internships', id)}/trainers`).send({ employeeId: selected.id });
    await scoped(inside.id).expect(201);
    await scoped(outside.id).expect(404);
    await f.grant(f.scoped.id, p.assignTrainers, 'ALL', 'DENY');
    const another = await employee();
    await f.api(f.scoped.token).post(`${route('internships', inside.id)}/trainers`)
      .send({ employeeId: another.id }).expect(403);
    await f.api().post(`${route('courses', inside.id)}/trainers`)
      .send({ employeeId: another.id }).expect(404);
  });

  it('preserves records under archived parents and rolls back when auditing fails', async () => {
    const offering = await internship();
    const selected = await employee();
    const created = (await assign('internships', offering.id, 'trainers', selected.id).expect(201)).body.data;
    await f.api().delete(f.root + '/' + offering.id).expect(200);
    await f.api().get(route('internships', offering.id)).expect(404);
    const history = (await f.api().get(route('internships', offering.id) + '/history').expect(200)).body.data;
    expect(history.items.map((row: { id: string }) => row.id)).toContain(created.id);
    const rollbackOffering = await internship();
    const rollbackEmployee = await employee();
    const spy = jest.spyOn(f.app.get(AuditService), 'sanitizeData')
      .mockImplementationOnce(() => { throw new Error('Fixture audit failure'); });
    try {
      await assign('internships', rollbackOffering.id, 'trainers', rollbackEmployee.id).expect(500);
    } finally { spy.mockRestore(); }
    expect(await f.prisma.offeringEmployee.count({
      where: { offeringId: rollbackOffering.id, employeeId: rollbackEmployee.id },
    })).toBe(0);
  });

  it('filters assignment pagination and counts correctly', async () => {
    const offering = await internship();
    const people = await Promise.all([employee(), employee(), employee()]);
    for (const row of people) await assign('internships', offering.id, 'trainers', row.id).expect(201);
    await assign('internships', offering.id, 'mentors', people[0].id).expect(201);
    const first = (await f.api().get(route('internships', offering.id))
      .query({ responsibility: 'TRAINER', limit: 2, page: 1 }).expect(200)).body.data;
    const second = (await f.api().get(route('internships', offering.id))
      .query({ responsibility: 'TRAINER', limit: 2, page: 2 }).expect(200)).body.data;
    expect(first.pagination).toMatchObject({ total: 3, totalPages: 2 });
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(1);
  });
});
