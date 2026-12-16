import { calculateAvailableBalance } from '../../leave/utils/leave.util';
import { points, type Report } from '../types/insight-contract.types';
import { date, iso, type ReportContext } from '../utils/insight-query.util';
import { attendance, people } from './workforce-scope.repository';

export async function workforceRecords(c: ReportContext, key: string): Promise<Report> {
  const { tx, period } = c;
  const page = { skip: c.skip, take: c.size, orderBy: { id: 'asc' as const } };
  if (key === 'attendance-corrections') {
    const where = { user: await people(c, 'attendance.review_correction'), attendanceRecord: await attendance(c),
      userId: { not: c.actor.sub } };
    const [rows, total] = await Promise.all([
      tx.attendanceCorrectionRequest.findMany({ where, ...page, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { status: true, createdAt: true, attendanceRecord: { select: { attendanceDate: true } },
          user: { select: { userCode: true } } } }),
      tx.attendanceCorrectionRequest.count({ where }),
    ]);
    return { total, rows: rows.map(row => ({ Employee: row.user.userCode, Attendance: date(row.attendanceRecord.attendanceDate),
      Submitted: iso(row.createdAt), Status: row.status })) };
  }
  const where = { user: await people(c, 'leave.view_balances'), year: period.today.getUTCFullYear() };
  const available = (row: { allocatedDays: unknown; carriedForward: unknown; adjustedDays: unknown; usedDays: unknown; pendingDays: unknown }) =>
    calculateAvailableBalance(Number(row.allocatedDays), Number(row.carriedForward), Number(row.adjustedDays),
      Number(row.usedDays), Number(row.pendingDays));
  const [rows, total, sums] = await Promise.all([
    tx.leaveBalance.findMany({ where, ...page, select: { allocatedDays: true, carriedForward: true, adjustedDays: true,
      usedDays: true, pendingDays: true, user: { select: { userCode: true } }, leaveType: { select: { name: true } } } }),
    tx.leaveBalance.count({ where }),
    tx.leaveBalance.aggregate({ where, _sum: { allocatedDays: true, carriedForward: true, adjustedDays: true,
      usedDays: true, pendingDays: true } }),
  ]);
  return { total, summary: points({ 'Available leave days': available(sums._sum) }),
    rows: rows.map(row => ({ Employee: row.user.userCode, Type: row.leaveType.name, 'Available days': available(row) })) };
}
