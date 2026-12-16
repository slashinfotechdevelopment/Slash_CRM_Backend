import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { createFixtureSession } from './e2e/session-fixtures';
import { createPhase83Fixture } from './phase83-fixture';

const root = '/api/insights/dashboard/';
const date = (day: string) => new Date(day + 'T00:00:00Z');
const yesterday = '2026-12-14';
const sectionNames = ['my-work', 'management', 'sales', 'development', 'training', 'hr', 'finance', 'support', 'notifications'];
type Result = { key: string; error?: string; metric?: { points: { label: string; value: number | string }[]; note?: string } };
jest.setTimeout(120000);

describe('Phase 17.5 consolidated Dashboard and shift corrections', () => {
  let f: Awaited<ReturnType<typeof createPhase83Fixture>>;
  let admin: ReturnType<Awaited<ReturnType<typeof createPhase83Fixture>>['api']>;
  let token: string;
  let unassigned: string;
  let originalDepartment: string;
  let currentShift: string;
  let historicalShift: string;

  beforeAll(async () => {
    expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
    f = await createPhase83Fixture();
    originalDepartment = f.valid.departmentId;
    await f.prisma.department.update({ where: { id: originalDepartment }, data: { name: 'Development and Business Systems' } });
    await f.prisma.department.update({ where: { id: f.other.id }, data: { name: 'Customer Success' } });
    await f.prisma.user.update({ where: { id: f.scoped.id }, data: { name: 'Asha Patel' } });
    await f.prisma.userDepartment.delete({ where: { userId_departmentId: { userId: f.stranger.id, departmentId: originalDepartment } } });
    await f.prisma.userDepartment.create({ data: { userId: f.stranger.id, departmentId: f.other.id } });
    unassigned = f.manager.id;
    await f.grant(f.scoped.id, 'attendance.view', 'OWN');
    await f.grant(f.scoped.id, 'tasks.view', 'OWN');
    await f.grant(f.manager.id, 'attendance.view', 'DEPARTMENT');
    const user = await f.prisma.user.findFirstOrThrow({ where: { userType: { code: 'SUPER_ADMIN' }, status: 'ACTIVE', deletedAt: null } });
    const session = await createFixtureSession(f.prisma, f.app.get(JwtService), { sub: user.id, email: user.email, userType: 'SUPER_ADMIN' });
    token = session.token;
    admin = f.api(token);

    const nonce = randomUUID().slice(0, 8);
    const policy = JSON.stringify({ paidAllowanceMinutes: 0, breakTypes: [] });
    const [regular, overnight] = await Promise.all([
      f.prisma.shiftDefinition.create({ data: { code: 'REGULAR-' + nonce, name: 'Regular Day Shift (09:00 - 18:00)',
        startTime: '09:00', endTime: '18:00', allowMultipleSessions: true, breakPolicySnapshot: policy } }),
      f.prisma.shiftDefinition.create({ data: { code: 'NIGHT-' + nonce, name: 'Historical Overnight Shift',
        startTime: '22:00', endTime: '06:00', isOvernight: true, gracePeriodMinutes: 0, autoCloseGraceMinutes: 0,
        breakPolicySnapshot: policy } }),
    ]);
    currentShift = regular.id;
    historicalShift = overnight.id;
    const profile = await f.prisma.employeeProfile.upsert({ where: { userId: f.scoped.id },
      update: {}, create: { userId: f.scoped.id } });
    for (const [id, startDate, endDate] of [[overnight.id, '2025-06-01', '2026-12-13'], [regular.id, '2026-12-14', null]] as const) {
      await f.prisma.employeeShiftAssignment.create({ data: { employeeProfileId: profile.id, userId: f.scoped.id,
        shiftDefinitionId: id, startDate: date(startDate), endDate: endDate ? date(endDate) : null } });
    }
    await f.prisma.attendanceRecord.create({ data: {
      userId: f.scoped.id, shiftDefinitionId: regular.id, attendanceDate: date(yesterday), status: 'PRESENT',
      shiftStartTimeSnapshot: new Date(yesterday + 'T03:30:00Z'), shiftEndTimeSnapshot: new Date(yesterday + 'T12:30:00Z'),
      halfDayThresholdSecondsSnapshot: 14400, fullDayThresholdSecondsSnapshot: 28800, overtimeThresholdSecondsSnapshot: 32400,
      netWorkingDurationSeconds: 28800, grossWorkingDurationSeconds: 28800, breakPolicySnapshot: policy,
    } });
    await f.prisma.task.create({ data: { taskCode: 'DASH-' + nonce, title: 'Restricted fixture task',
      description: 'Dashboard acceptance fixture', startDate: date(yesterday), createdById: f.manager.id,
      assigneeId: f.scoped.id, departmentId: originalDepartment } });
  });
  afterAll(async () => { await f?.app.close(); });

  it('uses the actual nested shift assignment and returns the historical overnight shift, zero settings and scoped no-assignment results', async () => {
    const path = '/api/attendance/shifts/effective/';
    const shift = (await admin.get(path + f.scoped.id).query({ date: yesterday }).expect(200)).body.data;
    expect(shift).toEqual(expect.objectContaining({ shiftDefinitionId: currentShift, endDateDisplay: 'Ongoing' }));
    expect(shift.shiftDefinition).toEqual(expect.objectContaining({
      name: 'Regular Day Shift (09:00 - 18:00)', timeRangeDisplay: '09:00 AM to 06:00 PM',
      gracePeriodMinutes: 15, halfDayThresholdMinutes: 240, fullDayThresholdMinutes: 480, allowMultipleSessions: true,
    }));
    const sameDepartment = (await f.api().get(path + f.scoped.id).query({ date: '2026-12-13' }).expect(200)).body.data;
    expect(sameDepartment).toEqual(expect.objectContaining({ shiftDefinitionId: historicalShift,
      shiftDefinition: expect.objectContaining({ name: 'Historical Overnight Shift', isOvernight: true, gracePeriodMinutes: 0, autoCloseGraceMinutes: 0 }) }));
    expect((await admin.get(path + unassigned).query({ date: yesterday }).expect(200)).body.data).toBeNull();
    expect((await admin.get(path + f.scoped.id).query({ date: '2025-05-01' }).expect(200)).body.data).toBeNull();
    await f.api(f.scoped.token).get(path + unassigned).query({ date: yesterday }).expect(403);
    const history = (await admin.get('/api/attendance/history').query({ search: 'Asha Patel', startDate: yesterday, endDate: yesterday }).expect(200)).body.data;
    expect(history.items).toEqual(expect.arrayContaining([expect.objectContaining({ employeeName: 'Asha Patel', attendanceDate: yesterday })]));
  });

  it('loads all nine sections and exposes filter choices only on applicable dashboards', async () => {
    const overview = (await admin.get('/api/insights/').expect(200)).body.data;
    expect(overview.sections.map((item: { key: string }) => item.key).sort()).toEqual([...sectionNames].sort());
    for (const section of sectionNames) {
      const result = (await admin.get(root + section).expect(200)).body.data;
      expect(result.items.length).toBeGreaterThan(0);
      expect(result.items.filter((item: Result) => item.error)).toEqual([]);
      const options = (await admin.get(root + section + '/filters').expect(200)).body.data;
      if (section === 'my-work') {
        expect(options).not.toHaveProperty('employee');
        expect(options).not.toHaveProperty('department');
      }
      if (section === 'notifications') expect(options).toHaveProperty('channel');
    }
  });

  it('keeps My Work personal for Super Admin and a restricted employee and reports valid empty attendance', async () => {
    const path = root + 'my-work';
    const self = f.api(f.scoped.token);
    await admin.get(path).query({ period: 'yesterday', employee: f.scoped.id, department: originalDepartment, serviceType: 'DEVELOPMENT' })
      .expect(400).expect(response => { expect(response.body.message).toMatch(/My Work shows your own records/); });
    await self.get(path).query({ employee: f.stranger.id }).expect(400);
    await self.get(root + 'finance').expect(403);
    const personal = (await self.get(path).query({ period: 'yesterday' }).expect(200)).body.data.items as Result[];
    expect(personal.find(item => item.key === 'my-work.my-tasks')?.metric?.points.length).toBeGreaterThan(0);
    const absence = (await admin.get(path).query({ period: 'yesterday' }).expect(200)).body.data.items as Result[];
    expect(absence.find(item => item.key === 'my-work.attendance')?.metric).toEqual(expect.objectContaining({ points: [],
      note: 'No attendance has been recorded for today.' }));
  });

  it('restricts employee search by department and counts the selected historical employee?s recorded work', async () => {
    const path = root + 'hr';
    const range = { period: 'custom', from: yesterday, to: yesterday };
    const filter = { employee: f.scoped.id, department: originalDepartment, status: 'PRESENT' };
    const options = (await admin.get(path + '/filters').query({ filter: 'employee', department: originalDepartment,
      selected: f.stranger.id }).expect(200)).body.data.employee;
    expect(options).toContainEqual({ id: f.scoped.id, name: 'Asha Patel' });
    expect(options.map((item: { id: string }) => item.id)).not.toContain(f.stranger.id);
    for (const individual of [{ employee: f.scoped.id }, { department: originalDepartment }, { status: 'PRESENT' }, filter]) {
      const results = (await admin.get(path).query({ ...individual, ...range }).expect(200)).body.data.items as Result[];
      expect(results.find(item => item.key === 'hr.attendance-trends')?.metric?.points).toContainEqual(
        expect.objectContaining({ label: yesterday, value: '8.00' }));
    }
    await admin.get(path).query({ ...filter, department: f.other.id, ...range }).expect(400)
      .expect(response => { expect(response.body.message).toMatch(/employee is not in that department/); });
    await admin.get(path).query({ serviceType: 'DEVELOPMENT', ...range }).expect(400);
    await admin.get(root + 'sales').query({ serviceType: 'DEVELOPMENT', period: 'yesterday' }).expect(200);
    const empty = (await admin.get(path).query({ ...filter, period: 'custom', from: '2025-06-01', to: '2025-06-01' })
      .expect(200)).body.data.items as Result[];
    expect(empty.find(item => item.key === 'hr.attendance-trends')?.metric?.points)
      .not.toContainEqual(expect.objectContaining({ value: '8.00' }));
    await f.grant(f.scoped.id, 'attendance.view', 'OWN', 'DENY');
    const restricted = f.api(f.scoped.token);
    await restricted.get(path + '/filters').expect(403);
  });
});
