import type { Prisma } from '../../../generated/prisma/client';
import { ForbiddenException } from '@nestjs/common';
import { trainingPermissions as p } from '../../training/constants/training-permissions.constants';
import type { Report } from '../types/insight-contract.types';
import { date, iso, type ReportContext } from '../utils/insight-query.util';
import { batches } from './execution-scope.repository';
import { financialTrainingEnrollment, trainingFeeSummary } from './training-financial-scope.repository';

export async function trainingRecords(c: ReportContext): Promise<Report> {
  const { tx, period, grants, measure } = c;
  const page = { skip: c.skip, take: c.size, orderBy: { id: 'asc' as const } };
  if (measure === 'attendance') {
    if (!grants.can(p.attendance)) throw new ForbiddenException('Training attendance is unavailable.');
    const where = { batch: await batches(c, undefined, p.attendance), day: period.dates };
    const [rows, total] = await Promise.all([
      tx.trainingAttendance.findMany({ where, ...page, select: { id: true, day: true, status: true,
        batch: { select: { code: true } }, session: { select: { title: true } } } }),
      tx.trainingAttendance.count({ where }),
    ]);
    return { total, rows: rows.map(row => ({ Batch: row.batch.code, Date: date(row.day), Session: row.session?.title ?? null, Status: row.status })) };
  }
  if (measure === 'syllabus' || measure === 'activities') {
    if (!grants.can(p.learning)) throw new ForbiddenException('Training learning records are unavailable.');
    const where = { batch: await batches(c, undefined, p.learning) };
    if (measure === 'syllabus') {
      const [rows, total] = await Promise.all([
        tx.trainingTopic.findMany({ where, ...page, select: { title: true, coveredAt: true, batch: { select: { code: true } } } }),
        tx.trainingTopic.count({ where }),
      ]);
      return { total, rows: rows.map(row => ({ Batch: row.batch.code, Topic: row.title, Covered: iso(row.coveredAt) })) };
    }
    const [rows, total] = await Promise.all([
      tx.trainingActivity.findMany({ where, ...page, select: { title: true, dueOn: true, batch: { select: { code: true } } } }),
      tx.trainingActivity.count({ where }),
    ]);
    return { total, rows: rows.map(row => ({ Batch: row.batch.code, Activity: row.title, Due: date(row.dueOn) })) };
  }
  if (measure === 'course' || measure === 'internship') {
    const kind = measure === 'course' ? 'COURSE' : 'INTERNSHIP';
    const where = { ...await financialTrainingEnrollment(c, kind), createdAt: period.timestamps };
    const [rows, totals] = await Promise.all([
      tx.trainingEnrollment.findMany({ where, ...page, select: { id: true, currency: true, financialType: true, total: true, createdAt: true } }),
      trainingFeeSummary(c, where),
    ]);
    return { ...totals, rows: rows.map(row => ({
      Enrollment: row.id, Date: iso(row.createdAt), Type: row.financialType, Currency: row.currency,
      'Contractual fee': row.financialType === 'FREE' || row.financialType === 'STIPEND_BASED' ? null : row.total?.toFixed(2) ?? null,
    })) };
  }
  const where = { batch: await batches(c), startsAt: measure === 'upcoming' ? { gte: period.now } : period.timestamps,
    status: measure === 'upcoming' ? 'SCHEDULED' as const : undefined };
  const [rows, total] = await Promise.all([
    tx.trainingSession.findMany({ where, ...page, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], select: {
      title: true, status: true, startsAt: true, endsAt: true, batch: { select: { code: true } },
    } }),
    tx.trainingSession.count({ where }),
  ]);
  return { total, rows: rows.map(row => ({ Batch: row.batch.code, Session: row.title, Status: row.status,
    Starts: iso(row.startsAt), Ends: iso(row.endsAt) })) };
}

export async function trainingBatches(c: ReportContext) {
  const kind = c.filters.part === 'COURSE' || c.filters.part === 'INTERNSHIP' ? c.filters.part : undefined;
  const scope: Prisma.TrainingBatchWhereInput = { AND: [await batches(c, kind), {
    createdAt: c.measure === 'trend' ? c.period.timestamps : undefined,
    status: c.measure === 'capacity' ? { notIn: ['COMPLETED', 'CLOSED', 'CANCELLED'] } : undefined,
  }] };
  const [rows, total] = await Promise.all([
    c.tx.trainingBatch.findMany({ where: scope, take: c.size, skip: c.skip, orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { code: true, name: true, kind: true, status: true, capacity: true, createdAt: true,
        _count: { select: { placements: { where: { activeSlot: 1 } } } } } }),
    c.tx.trainingBatch.count({ where: scope }),
  ]);
  return { total, rows: rows.map(row => ({ Batch: row.code, Name: row.name, Kind: row.kind, Status: row.status,
    Capacity: row.capacity, 'Active placements': row._count.placements, Created: iso(row.createdAt) })) };
}
