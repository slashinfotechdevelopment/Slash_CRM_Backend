import { calculateAvailableBalance } from '../../leave/utils/leave.util';
import type { Report } from '../types/insight-contract.types';
import type { ReportContext } from '../utils/insight-query.util';
import { reportRows } from './report-rows.repository';
import { trainingBatches, trainingRecords } from './training-record-reports.repository';

export function personalTraining(c: ReportContext): Promise<Report> {
  const own = { ...c, personal: true };
  return c.filters.part === 'UPCOMING' ? trainingRecords({ ...own, measure: 'upcoming' }) : trainingBatches(own);
}

export async function personalLeave(c: ReportContext): Promise<Report> {
  if (c.filters.part !== 'BALANCES')
    return reportRows.leave({ ...c, personal: true, measure: c.filters.part === 'UPCOMING' ? 'upcoming' : undefined });
  const where = { userId: c.actor.sub, year: c.period.today.getUTCFullYear() };
  const [total, rows] = await Promise.all([
    c.tx.leaveBalance.count({ where }),
    c.tx.leaveBalance.findMany({ where, skip: c.skip, take: c.size, orderBy: { leaveTypeId: 'asc' },
      select: { allocatedDays: true, carriedForward: true, adjustedDays: true, usedDays: true, pendingDays: true,
        leaveType: { select: { name: true } } } }),
  ]);
  return { total, rows: rows.map(row => ({ Type: row.leaveType.name, 'Available days': calculateAvailableBalance(
    Number(row.allocatedDays), Number(row.carriedForward), Number(row.adjustedDays), Number(row.usedDays), Number(row.pendingDays),
  ) })) };
}
