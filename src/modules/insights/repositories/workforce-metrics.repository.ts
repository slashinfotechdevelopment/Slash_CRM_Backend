import type { Prisma } from '../../../generated/prisma/client';
import { calculateAvailableBalance } from '../../leave/utils/leave.util';
import { workforceAvailability } from './workforce-availability.repository';
import { attendance, employees, leave, people } from './workforce-scope.repository';
import { distribution, points } from '../types/insight-contract.types';
import { date, hrs, iso, total, wants, type Metrics, type QueryContext, type SourceQuery } from '../utils/insight-query.util';

export const punctualityBasis = 'Recalculated using current shift grace and stored shift start. Historical grace is unavailable.';
export const recalculatedLate = 'Late under current shift policy';

export const attendanceMetrics: SourceQuery = async c => {
  const { tx, period } = c;
  const scope = await attendance(c);
  const result: Metrics = {};
  if (c.personal) {
    const active = await tx.attendanceSession.findFirst({ where: { userId: c.actor.sub, status: 'ACTIVE' }, select: { attendanceRecordId: true } });
    const row = await tx.attendanceRecord.findFirst({ where: { ...scope, ...(active ? { id: active.attendanceRecordId } :
      { attendanceDate: period.today }) }, select: { status: true, netWorkingDurationSeconds: true, sessions: {
      where: { checkInAt: { not: null }, status: { notIn: ['QUARANTINED', 'REJECTED'] } },
      select: { checkInAt: true, checkOutAt: true }, orderBy: { checkInAt: 'desc' }, take: 1,
    } } });
    const session = row?.sessions[0];
    return { today: { points: row ? points({ Status: row.status, 'Check-in': iso(session?.checkInAt) ?? 'Not recorded',
      'Check-out': iso(session?.checkOutAt) ?? 'Not recorded', 'Recorded hours': hrs(row.netWorkingDurationSeconds) }) : [],
      note: row ? undefined : 'No attendance has been recorded for today.',
      links: [{ label: 'My Attendance', path: '/attendance/my' }] } };
  }
  if (wants(c, 'today', 'presence')) {
    const current = await tx.attendanceRecord.groupBy({ by: ['status'], where: { ...scope, attendanceDate: period.today }, _count: true });
    result.today = { points: distribution(current, row => row.status) };
    result.presence = { points: [...distribution(current, row => row.status), {
      label: recalculatedLate, value: (await attendancePunctuality(c, { ...scope, attendanceDate: period.today })).late,
      filter: { part: 'LATE_CURRENT_POLICY' },
    }, { label: 'Exact historical punctuality', value: null }], note: punctualityBasis };
  }
  if (wants(c, 'missing')) {
    const missing = await tx.attendanceRecord.count({ where: { AND: [scope, { shiftEndTimeSnapshot: { lt: period.now },
      sessions: { some: { status: 'ACTIVE', checkInAt: { not: null }, checkOutAt: null } } }] } });
    result.missing = { points: points({ 'Open sessions past shift end': missing }) };
  }
  if (wants(c, 'hours', 'trend')) {
    const working = async (attendanceDate: typeof period.dates) => {
      const rows = await tx.attendanceRecord.aggregate({ where: { ...scope, attendanceDate },
        _sum: { netWorkingDurationSeconds: true }, _count: true });
      return points({ 'Attendance records': rows._count, 'Net working hours': hrs(rows._sum.netWorkingDurationSeconds) });
    };
    result.hours = { points: await working(period.dates), previous: await working(period.previousDates) };
    if (wants(c, 'trend')) {
      const workday = async (attendanceDate: typeof period.dates) => {
        const where = { ...scope, attendanceDate };
        const [daily, calendar] = await Promise.all([
          tx.attendanceRecord.groupBy({ by: ['attendanceDate'], where,
            _sum: { netWorkingDurationSeconds: true }, orderBy: { attendanceDate: 'asc' } }),
          tx.attendanceRecord.groupBy({ by: ['status'], where, _count: true, _sum: { verifiedOvertimeSeconds: true } }),
        ]);
        const markers = ['HOLIDAY', 'WEEKLY_OFF', 'ON_LEAVE', 'ABSENT'] as const;
        return [...daily.map(row => {
          const day = date(row.attendanceDate)!;
          return { label: day, value: hrs(row._sum.netWorkingDurationSeconds), unit: 'hours', range: { from: day, to: day } };
        }), ...markers.map(status => ({
          label: status, value: calendar.find(row => row.status === status)?._count ?? 0, filter: { status },
        })), { label: 'Verified overtime', value: hrs(calendar.reduce((sum, row) => sum + (row._sum.verifiedOvertimeSeconds ?? 0), 0)), unit: 'hours' }];
      };
      result.trend = { points: await workday(period.dates), previous: await workday(period.previousDates),
        note: 'Calendar categories use the status recorded for each attendance day. Working and overtime durations use stored shift-aware totals.' };
    }
  }
  if (wants(c, 'corrections')) {
    const view = await people(c, 'attendance.review_correction');
    result.corrections = { points: distribution(await tx.attendanceCorrectionRequest.groupBy({ by: ['status'],
      where: { user: view, attendanceRecord: scope, userId: { not: c.actor.sub } }, _count: true }), row => row.status) };
  }
  return result;
};

export const employeeMetrics: SourceQuery = async c => {
  const where = await employees(c), { tx } = c;
  const statuses = await tx.user.groupBy({ by: ['status'], where, _count: true });
  const result: Metrics = { overview: { points: [...points({ Employees: total(statuses) }), ...distribution(statuses, row => row.status)] } };
  if (wants(c, 'department', 'distribution')) {
    const groups = await tx.department.findMany({ where: { status: 'ACTIVE', deletedAt: null, users: { some: { user: where } } },
      select: { name: true, _count: { select: { users: { where: { user: where } } } } }, orderBy: { name: 'asc' }, take: 30 });
    result.department = { points: groups.map(row => ({ label: row.name, value: row._count.users })) };
    const roles = wants(c, 'distribution') ? await tx.role.findMany({ where: {
      status: 'ACTIVE', deletedAt: null, users: { some: { user: where } },
    }, select: { name: true, _count: { select: { users: { where: { user: where } } } } },
    orderBy: { name: 'asc' }, take: 30 }) : [];
    result.distribution = { points: [...result.department.points, ...roles.map(row => ({ label: 'Role · ' + row.name, value: row._count.users }))] };
  }
  return result;
};

export const leaveMetrics: SourceQuery = async c => {
  const scope = await leave(c), { tx, period } = c;
  const result: Metrics = {};
  if (wants(c, 'overview')) {
    const counts = (createdAt: typeof period.timestamps) => tx.leaveRequest.groupBy({
      by: ['status'], where: { ...scope, createdAt }, _count: true,
    });
    result.overview = { points: distribution(await counts(period.timestamps), row => row.status),
      previous: distribution(await counts(period.previousTimestamps), row => row.status) };
  }
  if (wants(c, 'current')) {
    const onLeave = await tx.user.count({ where: { AND: [await people(c, 'leave.view_requests'), { status: 'ACTIVE',
      leaveRequests: { some: { AND: [scope, { status: 'APPROVED', startDate: { lte: period.today }, endDate: { gte: period.today } }] } } }] } });
    result.current = { points: points({ 'Employees on approved leave': onLeave }) };
  }
  if (wants(c, 'available')) result.available = await workforceAvailability(c, scope);
  if (wants(c, 'upcoming', 'personal')) {
    const upcoming = await tx.leaveRequest.count({ where: { AND: [scope, { status: 'APPROVED', startDate: { gt: period.today } }] } });
    result.upcoming = { points: points({ 'Upcoming approved requests': upcoming }) };
    if (c.personal) {
      const pending = await tx.leaveRequest.count({ where: { AND: [scope, { status: 'PENDING' }] } });
      const balances = await tx.leaveBalance.findMany({ where: { userId: c.actor.sub, year: period.today.getUTCFullYear() },
        select: { allocatedDays: true, carriedForward: true, adjustedDays: true, usedDays: true, pendingDays: true,
          leaveType: { select: { name: true } } }, orderBy: { leaveTypeId: 'asc' } });
      result.personal = { points: [{ label: 'Pending requests', value: pending, filter: { part: 'PENDING' } },
        { label: 'Upcoming approved requests', value: upcoming, filter: { part: 'UPCOMING' } },
        ...balances.map(row => ({ label: row.leaveType.name, unit: 'available days', filter: { part: 'BALANCES' },
          value: calculateAvailableBalance(Number(row.allocatedDays), Number(row.carriedForward),
            Number(row.adjustedDays), Number(row.usedDays), Number(row.pendingDays)) }))],
        links: [{ label: 'My Leave', path: '/leave/my' }] };
    }
  }
  return result;
};

export const leaveBalanceMetrics: SourceQuery = async c => {
  const user = await people(c, 'leave.view_balances');
  const groups = await c.tx.leaveBalance.groupBy({ by: ['leaveTypeId'], where: { user, year: c.period.today.getUTCFullYear() },
    _sum: { allocatedDays: true, carriedForward: true, adjustedDays: true, usedDays: true, pendingDays: true },
    orderBy: { leaveTypeId: 'asc' }, take: 40 });
  const types = await c.tx.leaveType.findMany({ where: { id: { in: groups.map(row => row.leaveTypeId) } }, select: { id: true, name: true } });
  return { balance: { points: groups.map(({ leaveTypeId, _sum: s }) => ({
    label: types.find(row => row.id === leaveTypeId)?.name ?? 'Leave',
    value: calculateAvailableBalance(Number(s.allocatedDays), Number(s.carriedForward), Number(s.adjustedDays),
      Number(s.usedDays), Number(s.pendingDays)), unit: 'available days',
  })) } };
};


export async function attendancePunctuality(c: QueryContext, where: Prisma.AttendanceRecordWhereInput,
  onMeasured?: (day: Date, checkIn: Date, late: boolean, employee: string | null, recordedStatus: string) => void) {
  let after: string | undefined;
  let measured = 0;
  let late = 0;
  for (;;) {
    const batch = await c.tx.attendanceRecord.findMany({ where: { AND: [where, { id: { gt: after } }] },
      select: { id: true, attendanceDate: true, status: true, user: onMeasured ? { select: { userCode: true } } : false,
        shiftStartTimeSnapshot: true, shiftDefinition: { select: { gracePeriodMinutes: true } },
        sessions: { where: { checkInAt: { not: null }, status: { notIn: ['QUARANTINED', 'REJECTED'] } },
          orderBy: [{ checkInAt: 'asc' }, { id: 'asc' }], take: 1, select: { checkInAt: true } } },
      take: 500, orderBy: { id: 'asc' } });
    for (const row of batch) {
      const punch = row.sessions[0]?.checkInAt;
      if (!punch) continue;
      measured++;
      const isLate = +punch > +row.shiftStartTimeSnapshot + row.shiftDefinition.gracePeriodMinutes * 60000;
      if (isLate) late++;
      onMeasured?.(row.attendanceDate, punch, isLate, row.user?.userCode ?? null, row.status);
    }
    if (batch.length < 500) return { measured, late };
    after = batch[batch.length - 1].id;
  }
}
