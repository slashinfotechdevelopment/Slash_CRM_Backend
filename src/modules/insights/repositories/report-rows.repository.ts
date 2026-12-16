import { date, hrs, iso, type ReportContext } from '../utils/insight-query.util';
import type { Report } from '../types/insight-contract.types';
import { terminalProjects } from '../../projects/services/project-access.service';
import { attributedDealRows } from './sales-attribution.repository';
import { clients, deals, leads, quotes } from './sales-scope.repository';
import { batches, projects, tasks, work } from './execution-scope.repository';
import { billingRows, paymentRows } from './finance-report-rows.repository';
import { supportRows } from './support-report-rows.repository';
import { attendancePunctuality, punctualityBasis, recalculatedLate } from './workforce-metrics.repository';
import { attendance, employees, leave } from './workforce-scope.repository';

type Query = (c: ReportContext) => Promise<Report>;
const page = ({ size: take, skip }: ReportContext) => ({ take, skip });
const chronological = [{ createdAt: 'desc' }, { id: 'desc' }] as const;
const orderBy = [...chronological];

const sales: Query = async c => {
  const where = { ...await leads(c), leadDate: c.activity === false ? undefined : c.period.dates };
  const rows = await c.tx.lead.findMany({ where, ...page(c), orderBy: [{ leadDate: 'desc' }, { id: 'desc' }],
    select: { leadCode: true, leadDate: true, source: true, status: true, convertedAt: true } });
  return { total: await c.tx.lead.count({ where }), rows: rows.map(row => ({
    Lead: row.leadCode, Date: date(row.leadDate), Source: row.source, Status: row.status, Converted: iso(row.convertedAt),
  })) };
};
const dealRows: Query = async c => {
  if (c.filters.part || ['employee', 'department', 'service'].includes(c.measure ?? '')) return attributedDealRows(c);
  const where = { AND: [await deals(c), { confirmedAt: c.activity === false ? undefined : c.period.timestamps,
    status: ['confirmed', 'trend'].includes(c.measure ?? '') ? { in: ['CONFIRMED', 'COMPLETED'] as ('CONFIRMED' | 'COMPLETED')[] } : undefined }] };
  const rows = await c.tx.deal.findMany({ where, ...page(c), orderBy,
    select: { code: true, status: true, currency: true, customerPayable: true, confirmedAt: true } });
  return { total: await c.tx.deal.count({ where }), rows: rows.map(row => ({
    Deal: row.code, Status: row.status, Confirmed: iso(row.confirmedAt), Currency: row.currency,
    'Customer payable': row.customerPayable.toFixed(2),
  })) };
};
const clientRows: Query = async c => {
  const where = { ...await clients(c), createdAt: c.period.timestamps };
  const rows = await c.tx.client.findMany({ where, ...page(c), orderBy,
    select: { code: true, displayName: true, status: true, createdAt: true } });
  return { total: await c.tx.client.count({ where }), rows: rows.map(row => ({
    Client: row.code, Name: row.displayName, Status: row.status, Created: iso(row.createdAt),
  })) };
};
const quotations: Query = async c => {
  const where = await quotes(c);
  const [rows, groups] = await Promise.all([
    c.tx.quotationRevision.findMany({ where, ...page(c), orderBy,
      select: { status: true, quotationDate: true, currency: true, grandTotal: true, quotation: {
        select: { number: true, draftReference: true },
      } } }),
    c.tx.quotationRevision.groupBy({ where, by: ['status', 'currency'], _count: true, _sum: { grandTotal: true } }),
  ]);
  return { total: groups.reduce((sum, row) => sum + row._count, 0),
    summary: groups.map(row => ({ label: row.status + ' value', value: row._sum.grandTotal?.toFixed(2) ?? null, unit: row.currency })),
    rows: rows.map(row => ({
    Quotation: row.quotation.number ?? row.quotation.draftReference, Date: date(row.quotationDate),
    Status: row.status, Currency: row.currency, Total: row.grandTotal.toFixed(2),
  })) };
};
const projectRows: Query = async c => {
  const overdue = c.measure === 'deadlines';
  const where = { AND: [await projects(c), overdue ? {
    status: { notIn: terminalProjects }, plannedEnd: { lt: new Date(+c.period.today + 30 * 86400000) },
  } : {}] };
  const rows = await c.tx.project.findMany({ where, ...page(c), orderBy,
    select: { number: true, draftReference: true, name: true, status: true, plannedEnd: true } });
  return { total: await c.tx.project.count({ where }), rows: rows.map(row => ({
    Project: row.number ?? row.draftReference, Name: row.name, Status: row.status, 'Planned end': date(row.plannedEnd),
  })) };
};
const taskRows: Query = async c => {
  const where = await tasks(c);
  const rows = await c.tx.task.findMany({ where, ...page(c), orderBy, select: {
    taskCode: true, title: true, status: true, priority: true, dueDate: true, progress: true,
  } });
  return { total: await c.tx.task.count({ where }), rows: rows.map(row => ({
    Task: row.taskCode, Title: row.title, Status: row.status, Priority: row.priority, Due: iso(row.dueDate), Progress: row.progress,
  })) };
};
const workLogs: Query = async c => {
  const where = { AND: [await work(c), { workDate: c.period.dates, NOT: { correction: { is: { status: 'APPROVED' as const } } } }] };
  const rows = await c.tx.workLog.findMany({ where, ...page(c), orderBy: [{ workDate: 'desc' }, { id: 'desc' }],
    select: { workDate: true, workType: true, status: true, recordedSeconds: true } });
  const totals = await c.tx.workLog.aggregate({ where, _count: true, _sum: { recordedSeconds: true } });
  return { total: totals._count, summary: [{ label: 'Recorded hours', value: hrs(totals._sum.recordedSeconds) }], rows: rows.map(row => ({
    Date: date(row.workDate), Type: row.workType, Status: row.status, 'Recorded hours': hrs(row.recordedSeconds),
  })) };
};
const training = (kind: 'COURSE' | 'INTERNSHIP'): Query => async c => {
  const where = await batches(c, kind);
  const rows = await c.tx.trainingBatch.findMany({ where, ...page(c), orderBy,
    select: { code: true, name: true, status: true, capacity: true, plannedStart: true, plannedEnd: true,
      _count: { select: { placements: { where: { activeSlot: 1 } } } } } });
  return { total: await c.tx.trainingBatch.count({ where }), rows: rows.map(row => ({
    Batch: row.code, Name: row.name, Status: row.status, Start: date(row.plannedStart), End: date(row.plannedEnd),
    Capacity: row.capacity, 'Active placements': row._count.placements,
  })) };
};
const employeeRows: Query = async c => {
  const where = await employees(c);
  const rows = await c.tx.user.findMany({ where, ...page(c), orderBy: [{ userCode: 'asc' }, { id: 'asc' }],
    select: { userCode: true, name: true, status: true, departments: { where: { department: { status: 'ACTIVE', deletedAt: null } },
      select: { department: { select: { name: true } } } }, userRoles: { where: { role: { status: 'ACTIVE', deletedAt: null } },
        select: { role: { select: { name: true } } } } } });
  return { total: await c.tx.user.count({ where }), rows: rows.map(row => ({ Employee: row.userCode, Name: row.name, Status: row.status,
    ...(c.measure === 'department' || c.measure === 'distribution' ? {
      Departments: row.departments.map(item => item.department.name).join(', '),
      Roles: row.userRoles.map(item => item.role.name).join(', '),
    } : {}),
  })) };
};
const attendanceRows: Query = async c => {
  const scope = await attendance(c);
  const where = c.measure === 'missing' ? { AND: [scope, { shiftEndTimeSnapshot: { lt: c.period.now },
    sessions: { some: { status: 'ACTIVE' as const, checkInAt: { not: null }, checkOutAt: null } } }] }
    : { ...scope, attendanceDate: c.measure === 'today' || c.measure === 'presence' ? c.period.today : c.period.dates };
  if (c.filters.part === 'LATE_CURRENT_POLICY') {
    let total = 0;
    const rows: Report['rows'] = [];
    const summary = await attendancePunctuality(c, where, (day, punch, late, employee, recorded) => {
      if (!late) return;
      if (total >= c.skip && rows.length < c.size)
        rows.push({ Employee: employee, Date: date(day), 'First accepted check-in': iso(punch), 'Recorded attendance': recorded,
          Punctuality: recalculatedLate });
      total++;
    });
    return { total, rows, summary: [{ label: recalculatedLate, value: summary.late },
      { label: 'Punctuality basis', value: punctualityBasis }, { label: 'Exact historical punctuality', value: null }] };
  }
  const rows = await c.tx.attendanceRecord.findMany({ where, ...page(c), orderBy: [{ attendanceDate: 'desc' }, { id: 'desc' }],
    select: { status: true, attendanceDate: true, netWorkingDurationSeconds: true, verifiedOvertimeSeconds: true,
      user: { select: { userCode: true, name: true } } } });
  const totals = await c.tx.attendanceRecord.aggregate({ where, _count: true,
    _sum: { netWorkingDurationSeconds: true, verifiedOvertimeSeconds: true } });
  const summary = c.measure === 'presence' ? [{ label: recalculatedLate,
    value: (await attendancePunctuality(c, where)).late }, { label: 'Punctuality basis', value: punctualityBasis }, { label: 'Exact historical punctuality', value: null }] : [
    { label: 'Net working hours', value: hrs(totals._sum.netWorkingDurationSeconds), unit: 'hours' },
    { label: 'Verified overtime', value: hrs(totals._sum.verifiedOvertimeSeconds), unit: 'hours' },
  ];
  return { total: totals._count, summary, rows: rows.map(row => ({
    Date: date(row.attendanceDate), Employee: row.user.userCode, Name: row.user.name, Status: row.status,
    'Net hours': hrs(row.netWorkingDurationSeconds), 'Verified overtime hours': hrs(row.verifiedOvertimeSeconds),
  })) };
};
const leaveRows: Query = async c => {
  const scope = await leave(c);
  const where = c.personal && c.filters.part === 'PENDING' ? { ...scope, status: 'PENDING' as const }
    : c.measure === 'current' ? { AND: [scope, { status: 'APPROVED' as const,
    startDate: { lte: c.period.today }, endDate: { gte: c.period.today } }] }
    : c.measure === 'upcoming' ? { AND: [scope, { status: 'APPROVED' as const, startDate: { gt: c.period.today } }] }
    : { ...scope, createdAt: c.personal ? undefined : c.period.timestamps };
  const rows = await c.tx.leaveRequest.findMany({ where, ...page(c), orderBy, select: {
    requestNumber: true, startDate: true, endDate: true, totalDays: true, status: true, leaveType: { select: { name: true } },
  } });
  return { total: await c.tx.leaveRequest.count({ where }), rows: rows.map(row => ({
    Request: row.requestNumber, Type: row.leaveType.name, Start: date(row.startDate), End: date(row.endDate),
    Days: row.totalDays.toFixed(2), Status: row.status,
  })) };
};
export const reportRows: Record<string, Query> = {
  sales, deals: dealRows, clients: clientRows, quotations, projects: projectRows, tasks: taskRows, 'work-logs': workLogs,
  courses: training('COURSE'), internships: training('INTERNSHIP'), employees: employeeRows,
  attendance: attendanceRows, leave: leaveRows, billing: billingRows, payments: paymentRows, support: supportRows,
};
