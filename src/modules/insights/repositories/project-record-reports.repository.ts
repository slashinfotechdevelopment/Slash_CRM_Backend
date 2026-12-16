import { ProjectProgressMethod } from '../../../generated/prisma/enums';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { executionPermissions as p } from '../../projects/constants/execution-permissions.constants';
import type { ProjectsService } from '../../projects/services/projects.service';
import { optionalScope } from '../services/insight-access.service';
import type { Report } from '../types/insight-contract.types';
import { date, iso, status, type ReportContext } from '../utils/insight-query.util';
import { projects } from './execution-scope.repository';

export async function projectRecords(c: ReportContext, service: ProjectsService): Promise<Report> {
  const { tx, measure } = c;
  const base = await projects(c);
  const page = { skip: c.skip, take: c.size, orderBy: { id: 'asc' as const } };
  if (measure === 'milestones') {
    const where = { project: base };
    const [rows, total] = await Promise.all([
      tx.projectMilestone.findMany({ where, ...page, select: { name: true, status: true, plannedEnd: true,
        progress: true, project: { select: { name: true } } } }), tx.projectMilestone.count({ where }),
    ]);
    return { total, rows: rows.map(row => ({ Project: row.project.name, Milestone: row.name, Status: row.status,
      Due: date(row.plannedEnd), Progress: row.progress })) };
  }
  if (measure === 'deliverables') {
    const where = { project: base };
    const [rows, total] = await Promise.all([
      tx.projectDeliverable.findMany({ where, ...page, select: { title: true, status: true,
        project: { select: { name: true } } } }), tx.projectDeliverable.count({ where }),
    ]);
    return { total, rows: rows.map(row => ({ Project: row.project.name, Deliverable: row.title, Status: row.status })) };
  }
  if (measure === 'changes') {
    const project = await projects(c, p.changeView);
    const commercial = c.grants.can(p.commercial) ? await optionalScope(projects(c, p.changeView, p.commercial)) : null;
    const where = { current: true, order: { project } };
    const [rows, total] = await Promise.all([
      tx.changeOrderRevision.findMany({ where, ...page, select: { subject: true, status: true, order: {
        select: { number: true, draftReference: true, projectId: true, acceptance: { select: { confirmedAt: true } } },
      } } }), tx.changeOrderRevision.count({ where }),
    ]);
    const amounts = commercial ? await tx.changeOrderAcceptance.findMany({ where: { order: { project: commercial,
      OR: rows.map(row => row.order.number ? { number: row.order.number } : { draftReference: row.order.draftReference }) } },
      select: { snapshot: true, order: { select: { draftReference: true } } },
    }) : [];
    const money = new Map(amounts.map(row => [row.order.draftReference, record(row.snapshot)]));
    return { total, rows: rows.map(row => ({
      'Change Order': row.order.number ?? row.order.draftReference, Subject: row.subject, Status: row.status,
      Accepted: iso(row.order.acceptance?.confirmedAt),
      'Accepted value': string(record(money.get(row.order.draftReference)?.totals).grandTotal) || null,
      Currency: string(record(money.get(row.order.draftReference)?.document).currency) || null,
    })) };
  }

  const where = { AND: [base, { progressMethod: status(c.filters.part, ProjectProgressMethod) }] };
  const [rows, total] = await Promise.all([tx.project.findMany({ where, ...page }), tx.project.count({ where })]);
  const tasks = c.grants.can('tasks.view') ? await optionalScope(c.access.task(c.tx, c.actor, c.grants)) : null;
  return { total, rows: await Promise.all(rows.map(async row => ({
    Project: row.number ?? row.draftReference, Name: row.name, Method: row.progressMethod,
    Progress: row.progressMethod === 'TASKS' && !tasks ? null : await service.progress(tx, row, tasks ?? undefined),
  }))) };
}
