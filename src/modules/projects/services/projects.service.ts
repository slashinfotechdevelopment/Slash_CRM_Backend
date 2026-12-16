import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma, Project } from '../../../generated/prisma/client';
import { ProjectStatus, TaskPriority } from '../../../generated/prisma/enums';
import { departmentLabel, userLabel } from '../../clients/services/client-access.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, choice, dateOnly, idText, integer, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionAudit } from '../repositories/execution-audit.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ensureOpen, ProjectAccessService, terminalProjects } from './project-access.service';
import { ProjectCommercialService } from './project-commercial.service';
import { projectFields, projectFieldsFrom } from '../utils/project-input.util';
import { businessWorkDay } from '../repositories/work-intervals.repository';
import { validateWeights } from './project-lifecycle.service';
import { ProjectTeamService } from './project-team.service';
import { weightedMilestoneProgress } from '../utils/project-progress.util';

const labels = {
  client: { select: { id: true, displayName: true } },
  department: { select: departmentLabel },
  manager: { select: userLabel },
  responsible: { select: userLabel },
} satisfies Prisma.ProjectInclude;

const master = ({ agreement: _agreement, plannedCost: _cost, ...row }: Project) => ({ ...row, workType: 'DEVELOPMENT' });

@Injectable()
export class ProjectsService {
  constructor(private readonly access: ProjectAccessService, private readonly commercial: ProjectCommercialService,
    private readonly txs: QuotationTransactionsService, private readonly team: ProjectTeamService) {}

  list(actor: Actor, query: unknown) {
    const body = object(query, ['page', 'limit', 'search', 'status', 'clientId', 'dealId', 'acceptanceId', 'departmentId', 'managerId', 'employeeId', 'priority', 'from', 'to', 'overdue', 'sortBy', 'direction']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const search = body.search === undefined || body.search === '' ? undefined : requiredText(body.search, 'search', 180);
    const sortBy = choice(body.sortBy ?? 'updatedAt', ['updatedAt', 'plannedEnd', 'name', 'priority', 'status'] as const, 'project sort');
    const direction = choice(body.direction ?? 'desc', ['asc', 'desc'] as const, 'sort direction');
    const from = body.from === undefined ? undefined : dateOnly(body.from, 'planned completion from');
    const to = body.to === undefined ? undefined : dateOnly(body.to, 'planned completion through');
    const overdue = body.overdue === 'true' || body.overdue === true;
    return this.txs.db.$transaction(async tx => {
      const scope = await this.access.rows(tx, actor);
      const criteria: Prisma.ProjectWhereInput = {
        status: body.status === undefined ? undefined : choice(body.status, Object.values(ProjectStatus), 'status'),
        clientId: body.clientId === undefined ? undefined : idText(body.clientId),
        dealId: body.dealId === undefined ? undefined : idText(body.dealId),
        acceptanceId: body.acceptanceId === undefined ? undefined : idText(body.acceptanceId),
        priority: body.priority === undefined ? undefined : choice(body.priority, Object.values(TaskPriority), 'priority'),
        managerId: body.managerId === undefined ? undefined : idText(body.managerId),
        plannedEnd: { gte: from, lte: to },
        departmentId: body.departmentId === undefined ? undefined : idText(body.departmentId),
        OR: search ? [{ name: { contains: search } }, { number: { contains: search } },
          { draftReference: { contains: search } }] : undefined,
      };
      const employeeId = body.employeeId === undefined ? undefined : idText(body.employeeId);
      const associatedEmployee: Prisma.ProjectWhereInput = employeeId ? { OR: [
        { managerId: employeeId }, { responsibleId: employeeId }, { members: { some: { employeeId } } },
      ] } : {};
      const lateness = overdue ? { plannedEnd: { lt: businessWorkDay(new Date()) }, status: { notIn: terminalProjects } } : {};
      const where = { AND: [scope, criteria, associatedEmployee, lateness] };
      const [rows, total] = await Promise.all([
        tx.project.findMany({ where, include: labels, orderBy: [{ [sortBy]: direction }, { id: 'desc' }], skip, take: size }),
        tx.project.count({ where }),
      ]);
      return { items: rows.map(row => master(row)), page, limit: size, total };
    });
  }

  detail(actor: Actor, id: string) {
    return this.txs.db.$transaction(async tx => {
      const row = await this.access.row(tx, actor, id);
      const labeled = await tx.project.findUniqueOrThrow({ where: { id }, include: labels });
      const [progress, members, milestones, deliverables, dependencies] = await Promise.all([
        this.progress(tx, row),
        tx.projectMember.findMany({ where: { projectId: id }, include: { employee: { select: userLabel },
          department: { select: departmentLabel } }, orderBy: [{ startOn: 'desc' }, { id: 'desc' }] }),
        tx.projectMilestone.findMany({ where: { projectId: id }, include: { dependencies: { select: { requiresId: true } } },
          orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }] }),
        tx.projectDeliverable.findMany({ where: { projectId: id }, include: { revisions: { orderBy: { revision: 'desc' } } },
          orderBy: { title: 'asc' } }),
        this.dependencies(tx, actor, id),
      ]);
      return { ...master(labeled), ...labelsFrom(labeled), progress, members, milestones, deliverables, dependencies };
    });
  }

  create(actor: Actor, input: unknown) {
    const body = object(input, [...projectFields, 'source', 'initialTeam']);
    const team = body.initialTeam ?? [];
    if (!Array.isArray(team) || team.length > 30) throw new ConflictException('Choose up to 30 initial team members.');
    const data = projectFieldsFrom(body);
    return this.txs.write(async tx => {
      await this.access.destination(tx, actor, { ...data, createdById: actor.sub });
      const { allocations, ...source } = await this.commercial.resolve(tx, actor, body.source);
      const row = await tx.project.create({ data: { ...data, ...source, createdById: actor.sub,
        draftReference: 'PRJ-D-' + randomBytes(9).toString('hex').toUpperCase() } });
      if (allocations.length) await tx.projectAllocation.createMany({ data: allocations.map(line => ({ ...line, projectId: row.id })) });
      for (const member of team) await this.team.addIn(tx, actor, row.id, member);
      await executionAudit(tx, actor, 'Project', row.id, 'CREATE', {
        source: row.source, clientId: row.clientId, dealId: row.dealId, acceptanceId: row.acceptanceId,
        lines: allocations.map(line => line.lineKey), version: row.version,
      });
      return master(row);
    });
  }

  update(actor: Actor, id: string, input: unknown) {
    const body = object(input, [...projectFields, 'version']);
    return this.txs.write(async tx => {
      const current = await this.access.row(tx, actor, id, p.edit, true);
      ensureOpen(current);
      checkVersion(body.version, current.version);
      const merged = { ...current, plannedStart: current.plannedStart?.toISOString().slice(0, 10),
        plannedEnd: current.plannedEnd?.toISOString().slice(0, 10), estimatedHours: current.estimatedHours?.toFixed(2), ...body };
      const data = projectFieldsFrom(merged);
      if (current.departmentId !== data.departmentId) {
        const usage = await tx.project.findUniqueOrThrow({ where: { id }, select: {
          _count: { select: { members: true, tasks: true, workLogs: true, milestones: true, changeOrders: true } },
        } });
        if (Object.values(usage._count).some(Boolean)) throw new ConflictException('Operational history fixes the project department.');
      }
      await this.access.destination(tx, actor, { ...data, createdById: current.createdById }, p.edit);
      if (data.progressMethod === 'MILESTONES' && current.status !== 'DRAFT') await validateWeights(tx, id);
      const saved = await tx.project.update({ where: { id }, data: { ...data, version: { increment: 1 } } });
      await executionAudit(tx, actor, 'Project', id, 'UPDATE', {
        version: saved.version, fields: Object.keys(body).filter(field => field !== 'version'),
        fromManager: current.managerId, manager: saved.managerId,
        fromResponsible: current.responsibleId, responsible: saved.responsibleId,
      });
      return master(saved);
    });
  }

  commercialView(actor: Actor, id: string) {
    return this.txs.db.$transaction(async tx => this.commercial.read(tx, await this.access.row(tx, actor, id, p.commercial)));
  }

  setProgress(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'progress', 'reason']);
    const value = integer(body.progress, 'progress', 0, 100), reason = requiredText(body.reason, 'progress reason', 500);
    return this.txs.write(async tx => {
      const row = await this.access.row(tx, actor, id, p.manualProgress, true);
      checkVersion(body.version, row.version);
      ensureOpen(row);
      if (row.progressMethod !== 'MANUAL') throw new ConflictException('Choose manual progress before recording an override.');
      const saved = await tx.project.update({ where: { id }, data: { manualProgress: value, version: { increment: 1 } } });
      await executionAudit(tx, actor, 'ProjectProgress', id, 'UPDATE', {
        from: row.manualProgress, progress: value, reason, version: saved.version,
      });
      return { id, progress: saved.manualProgress, version: saved.version };
    });
  }

  async progress(tx: Tx, row: Project, taskScope?: Prisma.TaskWhereInput) {
    if (row.progressMethod === 'MANUAL') return row.manualProgress;
    if (row.progressMethod === 'TASKS') {
      const values = await tx.task.aggregate({ where: { projectId: row.id, deletedAt: null, status: { not: 'CANCELLED' }, AND: taskScope ? [taskScope] : undefined },
        _avg: { progress: true } });
      return Math.round(values._avg.progress ?? 0);
    }
    const milestones = await tx.projectMilestone.findMany({ where: { projectId: row.id, status: { not: 'CANCELLED' } },
      select: { progress: true, weight: true } });
    return weightedMilestoneProgress(milestones);
  }

  private async dependencies(tx: Tx, actor: Actor, id: string) {
    return tx.project.findMany({ where: { AND: [await this.access.rows(tx, actor),
      { requiredFor: { some: { projectId: id } } }] }, select: { id: true, name: true, number: true, status: true } });
  }
}

function labelsFrom(row: Prisma.ProjectGetPayload<{ include: typeof labels }>) {
  return { client: row.client, department: row.department, manager: row.manager, responsible: row.responsible };
}
