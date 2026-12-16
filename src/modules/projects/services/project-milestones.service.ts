import { ConflictException, Injectable } from '@nestjs/common';
import type { Project } from '../../../generated/prisma/client';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { checkVersion, choice, decimal, idText, integer, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import { SettingsStoreService, type Actor, type Tx } from '../../settings/services/settings-store.service';
import { executionAudit } from '../repositories/execution-audit.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ensureOpen, ProjectAccessService } from './project-access.service';
import { dateOrder, hours, optionalDay, optionalId } from '../utils/project-input.util';
import { validateWeights } from './project-lifecycle.service';

export const developmentMilestones = ['Requirement Gathering', 'Planning', 'UI/UX Design', 'Backend Development',
  'Frontend Development', 'Mobile Development', 'Integration', 'Testing', 'Deployment', 'Customer Handover'];
const statuses = ['PLANNED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const;

@Injectable()
export class ProjectMilestonesService {
  constructor(private readonly access: ProjectAccessService, private readonly txs: QuotationTransactionsService,
    private readonly settings: SettingsStoreService) {}

  save(actor: Actor, projectId: string, input: unknown, id?: string) {
    const body = object(input, ['version', 'name', 'description', 'criteria', 'responsibleId', 'displayOrder',
      'status', 'required', 'weight', 'progress', 'plannedStart', 'plannedEnd', 'estimatedHours']);
    const plannedStart = optionalDay(body.plannedStart, 'planned start'), plannedEnd = optionalDay(body.plannedEnd, 'planned end');
    dateOrder(plannedStart, plannedEnd);
    const status = choice(body.status ?? 'PLANNED', statuses, 'milestone status'), responsibleId = optionalId(body.responsibleId);
    const progress = status === 'COMPLETED' ? 100 : integer(body.progress ?? 0, 'milestone progress', 0, 100);
    if (body.required !== undefined && typeof body.required !== 'boolean')
      throw new ConflictException('Milestone required must be a boolean.');
    return this.txs.write(async tx => {
      const project = await this.access.row(tx, actor, projectId, p.milestones, true);
      ensureOpen(project);
      const current = id ? await this.access.milestone(tx, projectId, id) : null;
      if (current) checkVersion(body.version, current.version);
      if (responsibleId) await this.access.employee(tx, project.departmentId, responsibleId);
      if (current && ['IN_PROGRESS', 'COMPLETED'].includes(status)) await this.dependenciesReady(tx, projectId, current.id, status);
      if (current?.status === 'COMPLETED' && status !== 'COMPLETED' &&
          await tx.milestoneDependency.count({ where: { requiresId: current.id,
            milestone: { status: { in: ['IN_PROGRESS', 'COMPLETED'] } } } }))
        throw new ConflictException('Active dependent milestones require this milestone to remain completed.');
      const now = new Date();
      const data = { name: requiredText(body.name, 'milestone name', 160),
        description: nullableText(body.description, 'milestone description', 9000),
        criteria: nullableText(body.criteria, 'completion criteria', 9000),
        displayOrder: integer(body.displayOrder ?? 0, 'display order', 0, 10000),
        required: body.required !== false, weight: decimal(body.weight ?? '0', 'weight', 2, '100'),
        progress, plannedStart, plannedEnd, status, responsibleId, estimatedHours: hours(body.estimatedHours),
        actualStart: current?.actualStart ?? (['IN_PROGRESS', 'COMPLETED'].includes(status) ? now : null),
        actualEnd: status === 'COMPLETED' ? current?.actualEnd ?? now : null,
      };
      const row = current ? await tx.projectMilestone.update({ where: { id: current.id },
        data: { ...data, version: { increment: 1 } } }) :
        await tx.projectMilestone.create({ data: { ...data, projectId } });
      if (project.status !== 'DRAFT' && project.progressMethod === 'MILESTONES') await validateWeights(tx, projectId);
      await executionAudit(tx, actor, 'ProjectMilestone', projectId, current ? 'UPDATE' : 'CREATE', {
        id: row.id, from: current?.status ?? null, status: row.status, progress: row.progress, version: row.version,
      });
      return row;
    });
  }

  presets(actor: Actor, projectId: string, input: unknown) {
    const body = object(input, ['names']);
    const values = body.names;
    if (!Array.isArray(values) || values.length === 0 || values.length > developmentMilestones.length)
      throw new ConflictException('Choose one or more development milestones.');
    const names = values.map(name => choice(name, developmentMilestones, 'development milestone'));
    if (new Set(names).size !== names.length) throw new ConflictException('Choose each preset once.');
    return this.txs.write(async tx => {
      const project = await this.access.row(tx, actor, projectId, p.milestones, true);
      ensureOpen(project);
      if (await tx.projectMilestone.count({ where: { projectId, name: { in: names } } }))
        throw new ConflictException('One or more presets are already in the project.');
      const previous = await tx.projectMilestone.aggregate({ where: { projectId }, _max: { displayOrder: true } });
      const offset = previous._max.displayOrder ?? 0;
      await tx.projectMilestone.createMany({ data: names.map((name, index) => ({ projectId, name, displayOrder: offset + index + 1 })) });
      await executionAudit(tx, actor, 'ProjectMilestone', projectId, 'CREATE', { presets: names });
      return tx.projectMilestone.findMany({ where: { projectId, name: { in: names } }, orderBy: { displayOrder: 'asc' } });
    });
  }

  dependency(actor: Actor, projectId: string, input: unknown, milestoneId?: string) {
    const body = object(input, ['requiresId', 'action']);
    const requiresId = idText(body.requiresId), action = choice(body.action ?? 'ADD', ['ADD', 'REMOVE'], 'dependency action');
    return this.txs.write(async tx => {
      await this.settings.lockInstallation(tx);
      const project = await this.access.row(tx, actor, projectId, p.milestones, true);
      ensureOpen(project);
      if (milestoneId) await this.milestoneEdge(tx, projectId, milestoneId, requiresId, action);
      else await this.projectEdge(tx, actor, project, requiresId, action);
      await executionAudit(tx, actor, 'ProjectDependency', projectId, 'UPDATE', { milestoneId: milestoneId ?? null, requiresId, action });
      return { projectId, milestoneId, requiresId, action };
    });
  }

  private async dependenciesReady(tx: Tx, projectId: string, milestoneId: string, status: string) {
    if (await tx.milestoneDependency.count({ where: { milestoneId, requires: { status: { not: 'COMPLETED' } } } }))
      throw new ConflictException('Complete the required milestones first.');
    if (status === 'COMPLETED' && await tx.projectDeliverable.count({
      where: { projectId, milestoneId, required: true, status: { not: 'APPROVED' } },
    })) throw new ConflictException('Approve the required milestone deliverables first.');
  }

  private async milestoneEdge(tx: Tx, projectId: string, id: string, requiresId: string, action: 'ADD' | 'REMOVE') {
    const row = await this.access.milestone(tx, projectId, id), required = await this.access.milestone(tx, projectId, requiresId);
    const key = { milestoneId: id, requiresId };
    if (action === 'REMOVE') return tx.milestoneDependency.deleteMany({ where: key });
    if (!['PLANNED', 'ON_HOLD'].includes(row.status) && required.status !== 'COMPLETED')
      throw new ConflictException('An active milestone can depend only on completed work.');
    const edges = await tx.milestoneDependency.findMany({ where: { projectId } });
    assertAcyclic(id, requiresId, edges.map(edge => [edge.milestoneId, edge.requiresId]));
    return tx.milestoneDependency.upsert({ where: { milestoneId_requiresId: key }, update: {}, create: { ...key, projectId } });
  }

  private async projectEdge(tx: Tx, actor: Actor, project: Project, requiresId: string, action: 'ADD' | 'REMOVE') {
    const required = await this.access.row(tx, actor, requiresId);
    const key = { projectId: project.id, requiresId };
    if (action === 'REMOVE') return tx.projectDependency.deleteMany({ where: key });
    if (!['DRAFT', 'PLANNED', 'ON_HOLD'].includes(project.status) && !['COMPLETED', 'CLOSED'].includes(required.status))
      throw new ConflictException('An active project can depend only on completed work.');
    const edges = await tx.projectDependency.findMany({ select: { projectId: true, requiresId: true } });
    assertAcyclic(project.id, requiresId, edges.map(edge => [edge.projectId, edge.requiresId]));
    return tx.projectDependency.upsert({ where: { projectId_requiresId: key }, update: {}, create: key });
  }
}

export function assertAcyclic(target: string, required: string, edges: [string, string][]) {
  const next = new Map<string, string[]>();
  for (const [from, to] of edges) {
    const links = next.get(from) ?? [];
    links.push(to);
    next.set(from, links);
  }
  const pending = [required], seen = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (id === target) throw new ConflictException('This dependency would create a cycle.');
    if (seen.has(id)) continue;
    seen.add(id);
    pending.push(...(next.get(id) ?? []));
  }
}
