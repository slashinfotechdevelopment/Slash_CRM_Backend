import type { Prisma } from '../../../generated/prisma/client';
import { recognizedHoliday, weeklyOffDays } from '../../leave/utils/leave-calendar-rules.util';
import { optionalScope } from '../services/insight-access.service';
import { points } from '../types/insight-contract.types';
import type { QueryContext, ReportContext, WidgetContext } from '../utils/insight-query.util';
import { leave, people } from './workforce-scope.repository';

async function* workforceRows(c: QueryContext, leaveScope: Prisma.LeaveRequestWhereInput) {
  const { tx, period } = c;
  const today = period.today;
  const active = { AND: [await people(c, 'leave.view_requests'), { status: 'ACTIVE' as const }] };
  const attendance = c.grants.can('attendance.view') ? await optionalScope(people(c, 'attendance.view')) : null;
  const [holidays, policies] = await Promise.all([
    tx.holiday.findMany({ where: { date: today, status: 'ACTIVE', isOptional: false },
      select: { scopeType: true, departmentId: true } }),
    tx.weeklyOffPolicy.findMany({ where: { status: 'ACTIVE', effectiveFrom: { lte: today },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: today } }] }, orderBy: { createdAt: 'desc' },
      select: { scopeType: true, userId: true, departmentId: true, location: true, daysOfWeek: true } }),
  ]);
  let after: string | undefined;
  for (;;) {
    const rows = await tx.user.findMany({ where: { ...active, id: { gt: after } }, orderBy: { id: 'asc' }, take: 500,
      select: { id: true, userCode: true, departments: { take: 1, select: { departmentId: true } }, employeeProfile: { select: { notes: true,
        shiftAssignments: { where: { startDate: { lte: today }, OR: [{ endDate: null }, { endDate: { gte: today } }] },
          select: { id: true }, take: 1 } } },
        leaveRequests: { where: { AND: [leaveScope, { status: 'APPROVED', startDate: { lte: today }, endDate: { gte: today } }] },
          select: { id: true }, take: 1 },
      } });
    let present: Set<string> | null = null, remote: Set<string> | null = null, overtimeApproved: Set<string> | null = null;
    if (attendance && rows.length) {
      const user = { AND: [attendance, { id: { in: rows.map(row => row.id) } }] };
      const [recorded, wfh, overtime] = await Promise.all([
        tx.attendanceRecord.groupBy({ by: ['userId'], where: { user, attendanceDate: today } }),
        tx.attendanceWfhRequest.groupBy({ by: ['userId'], where: { user, status: 'APPROVED',
          startDate: { lte: today }, endDate: { gte: today } } }),
        tx.attendanceOvertimeRequest.groupBy({ by: ['userId'], where: { user, status: 'APPROVED', attendanceDate: today } }),
      ]);
      present = new Set(recorded.map(row => row.userId));
      remote = new Set(wfh.map(row => row.userId));
      overtimeApproved = new Set(overtime.map(row => row.userId));
    }
    for (const row of rows) {
      const department = row.departments[0]?.departmentId;
      const state: keyof typeof rosterLabels = recognizedHoliday(holidays, department) ? 'HOLIDAY'
        : weeklyOffDays(policies, row.id, department, row.employeeProfile?.notes).includes(today.getUTCDay()) ? 'WEEKLY_OFF'
        : row.leaveRequests.length ? 'APPROVED_LEAVE' : row.employeeProfile?.shiftAssignments.length ? 'SCHEDULED' : 'NO_SHIFT';
      yield { code: row.userCode, state,
        recorded: present?.has(row.id) ?? null, remote: remote?.has(row.id) ?? null, overtime: overtimeApproved?.has(row.id) ?? null };
    }
    if (rows.length < 500) break;
    after = rows[rows.length - 1].id;
  }
}

export const rosterLabels = {
  HOLIDAY: 'On a holiday', WEEKLY_OFF: 'Weekly off', APPROVED_LEAVE: 'On approved leave on working day',
  SCHEDULED: 'Scheduled to work', NO_SHIFT: 'Without a shift assignment',
} as const;

export async function workforceAvailability(c: WidgetContext, leaveScope: Prisma.LeaveRequestWhereInput) {
  const summary: Record<string, number> = Object.fromEntries(Object.keys(rosterLabels).map(key => [key, 0]));
  let active = 0;
  let recorded: number | null = null, remote: number | null = null, overtime: number | null = null;
  for await (const row of workforceRows(c, leaveScope)) {
    active++;
    summary[row.state]++;
    if (row.recorded !== null) recorded = (recorded ?? 0) + Number(row.recorded);
    if (row.remote !== null) remote = (remote ?? 0) + Number(row.remote);
    if (row.overtime !== null) overtime = (overtime ?? 0) + Number(row.overtime);
  }
  return { points: [...points({ 'Active employees': active }),
    ...Object.entries(rosterLabels).map(([part, label]) => ({ label, value: summary[part], filter: { part } })),
    ...[['ATTENDANCE', 'With an attendance record', recorded], ['WFH', 'With approved WFH', remote],
      ['OVERTIME', 'With approved overtime', overtime]].map(([part, label, value]) => ({
      label: String(label), value, filter: { part: String(part) },
    }))],
    note: 'Roster counts apply the leave calendar and effective shift assignment. Attendance, WFH and overtime counts use the intersecting attendance scope.' };
}

export async function workforceRoster(c: ReportContext) {
  let total = 0;
  const rows = [];
  const part = c.filters.part;
  for await (const row of workforceRows(c, await leave(c))) {
    const preserve = !part || part === row.state || part === 'ATTENDANCE' && row.recorded
      || part === 'WFH' && row.remote || part === 'OVERTIME' && row.overtime;
    if (!preserve) continue;
    if (total >= c.skip && rows.length < c.size) rows.push({ Employee: row.code, Availability: rosterLabels[row.state],
      Attendance: flag(row.recorded), WFH: flag(row.remote), Overtime: flag(row.overtime) });
    total++;
  }
  return { total, rows };
}

const flag = (value: boolean | null) => value === null ? null : value ? 'Yes' : 'No';
