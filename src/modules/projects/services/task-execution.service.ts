import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma, Task } from '../../../generated/prisma/client';
import { ClientAccessService } from '../../clients/services/client-access.service';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionAudit } from '../repositories/execution-audit.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ensureOpen, ProjectAccessService } from './project-access.service';
import { optionalId } from '../utils/project-input.util';
import { businessWorkDay } from '../repositories/work-intervals.repository';

import { isTraining, mergedTraining, trainingFields, trainingIds, TrainingWorkContextService, type TrainingInput } from '../../training/services/training-work-context.service';

type Input = TrainingInput & { workType?: string; projectId?: string | null; milestoneId?: string | null };
type Context = Pick<Task, 'workType' | 'projectId' | 'milestoneId'>;
type TaskLabel = Context & Pick<Task, 'id' | 'batchId' | 'offeringId' | 'sessionId' | 'topicId' | 'activityId' | 'placementId'>;

export function contextProvided(input: Input) {
  return input.workType !== undefined || input.projectId !== undefined || input.milestoneId !== undefined || trainingIds.some(key => input[key] !== undefined);
}

@Injectable()
export class TaskExecutionService {
  constructor(private readonly projects: ProjectAccessService, private readonly clients: ClientAccessService,
    readonly training: TrainingWorkContextService) {}

  async create(tx: Tx, actor: Actor, input: Input, assigneeId: string | null, departmentId: string) {
    if (!contextProvided(input)) return {};
    return this.destination(tx, actor, input, assigneeId, departmentId);
  }

  async update(tx: Tx, actor: Actor, before: Task, input: Input) {
    if (!contextProvided(input) && !before.projectId && !before.batchId) return {};
    const kind = input.workType ?? before.workType;
    const moved = kind !== before.workType;
    const contextual = {
      ...mergedTraining(before, input),
      workType: kind,
      projectId: input.projectId !== undefined ? input.projectId : moved ? null : before.projectId,
      milestoneId: input.milestoneId !== undefined ? input.milestoneId :
        input.projectId !== undefined && input.projectId !== before.projectId || moved ? null : before.milestoneId,
    };
    const lockIds = [...new Set([before.projectId, contextual.projectId].filter((id): id is string => Boolean(id)))].sort();
    for (const id of lockIds) ensureOpen(await this.projects.row(tx, actor, id, p.edit, true));
    const batchIds = [...new Set([before.batchId, contextual.batchId].filter((id): id is string => Boolean(id)))].sort();
    for (const id of batchIds) {
      if (contextProvided(input)) await this.training.assignment(tx, actor, id, null);
      else await this.training.access.batch(tx, actor, id, undefined, true);
    }
    await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${before.id} FOR UPDATE`;
    const current = await tx.task.findUniqueOrThrow({ where: { id: before.id } });
    if (current.projectId !== before.projectId || current.milestoneId !== before.milestoneId ||
        current.workType !== before.workType || trainingIds.some(key => current[key] !== before[key]) ||
        current.assigneeId !== before.assigneeId || current.deletedAt)
      throw new ConflictException('The Task changed. Reload before saving.');
    const changed = current.workType !== contextual.workType || current.projectId !== contextual.projectId ||
      current.milestoneId !== contextual.milestoneId || trainingIds.some(key => current[key] !== (contextual[key] ?? null));
    if (!changed) return {};
    if (await tx.supportTaskLink.count({ where: { taskId: before.id } }))
      throw new ConflictException('A support-linked Task keeps its existing execution context.');
    if (await tx.workLog.count({ where: { taskId: before.id } }) || await tx.taskTimeEntry.count({ where: { taskId: before.id } }))
      throw new ConflictException('A Task with recorded work cannot move to another execution context.');
    const destination = await this.destination(tx, actor, contextual, current.assigneeId, current.departmentId);
    await executionAudit(tx, actor, 'TaskContext', before.id, 'UPDATE', {
      from: { workType: current.workType, projectId: current.projectId, milestoneId: current.milestoneId, ...trainingFields(current) },
      to: { workType: destination.workType, projectId: destination.projectId, milestoneId: destination.milestoneId, ...trainingFields(destination) },
    });
    await tx.taskActivityLog.create({ data: { taskId: current.id, performedBy: actor.sub,
      action: 'TASK_CONTEXT_CHANGED', metadata: { from: current.workType, to: destination.workType } } });
    return destination;
  }

  async filter(tx: Tx, actor: Actor, input: Input): Promise<Prisma.TaskWhereInput> {
    if (isTraining(input.workType) || trainingIds.some(key => input[key])) {
      if (input.projectId || input.milestoneId) throw new BadRequestException('Training Tasks use a batch context.');
      return this.training.filter(tx, actor, input);
    }
    if (input.workType === 'INTERNAL' && (input.projectId || input.milestoneId))
      throw new BadRequestException('Internal Tasks have no Project or milestone.');
    if (input.milestoneId && !input.projectId) throw new BadRequestException('Choose a Project for this milestone.');
    if (input.projectId) {
      await this.projects.row(tx, actor, input.projectId);
      if (input.milestoneId) await this.projects.milestone(tx, input.projectId, input.milestoneId);
      return { workType: 'DEVELOPMENT', projectId: input.projectId, milestoneId: input.milestoneId ?? undefined };
    }
    return { workType: input.workType === 'INTERNAL' ? 'INTERNAL' : input.workType === 'DEVELOPMENT' ? 'DEVELOPMENT' : undefined };
  }

  async labels<T extends TaskLabel>(tx: Tx, actor: Actor, tasks: T[]) {
    const ids = [...new Set(tasks.flatMap(task => task.projectId ? [task.projectId] : []))];
    if (!ids.length) return this.training.labels(tx, actor, tasks);
    let where: Prisma.ProjectWhereInput = { OR: [] };
    try { where = await this.projects.rows(tx, actor); } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
    }
    const projects = await tx.project.findMany({ where: { AND: [where, { id: { in: ids } }] },
      select: { id: true, name: true, number: true, clientId: true } });
    const milestoneIds = tasks.flatMap(task => task.milestoneId ? [task.milestoneId] : []);
    const milestones = await tx.projectMilestone.findMany({ where: { id: { in: milestoneIds },
      projectId: { in: projects.map(project => project.id) } }, select: { id: true, projectId: true, name: true } });
    let clientWhere: Prisma.ClientWhereInput = { OR: [] };
    try { clientWhere = this.clients.where(await this.clients.grant(tx, actor, 'clients.view')); }
    catch (error) { if (!(error instanceof ForbiddenException)) throw error; }
    const clients = await tx.client.findMany({ where: { AND: [clientWhere,
      { id: { in: projects.map(project => project.clientId) }, deletedAt: null }] },
      select: { id: true, displayName: true } });
    const projectsById = new Map(projects.map(project => [project.id, project]));
    const clientsById = new Map(clients.map(client => [client.id, client]));
    const milestonesById = new Map(milestones.map(milestone => [milestone.id, milestone]));
    const labeled = tasks.map(task => {
      if (!task.projectId) return task;
      const project = task.projectId ? projectsById.get(task.projectId) : undefined;
      const milestone = project && task.milestoneId ? milestonesById.get(task.milestoneId) : undefined;
      const client = project ? clientsById.get(project.clientId) : undefined;
      return { ...task, projectId: project?.id ?? null, milestoneId: milestone?.id ?? null,
        execution: project ? { project: { id: project.id, name: project.name, number: project.number }, milestone, client } : null };
    });
    return this.training.labels(tx, actor, labeled);
  }

  private async destination(tx: Tx, actor: Actor, input: Input, assigneeId: string | null, departmentId: string) {
    const workType = input.workType ?? 'INTERNAL', projectId = optionalId(input.projectId), milestoneId = optionalId(input.milestoneId);
    if (isTraining(workType)) {
      const result = await this.training.destination(tx, actor, workType, input, assigneeId, true);
      return { workType, projectId: null, milestoneId: null, departmentId: result.departmentId!, ...result.fields };
    }
    const result = await this.training.destination(tx, actor, workType === 'DEVELOPMENT' ? workType : 'INTERNAL', input, null, true);
    if (workType === 'INTERNAL') {
      if (projectId || milestoneId) throw new BadRequestException('Internal Tasks have no Project or milestone.');
      return { workType, projectId: null, milestoneId: null, departmentId, ...result.fields } as const;
    }
    if (workType !== 'DEVELOPMENT' || !projectId)
      throw new BadRequestException('Development Tasks require a Project.');
    const project = await this.projects.row(tx, actor, projectId, p.edit, true);
    ensureOpen(project);
    if (milestoneId) {
      const milestone = await this.projects.milestone(tx, projectId, milestoneId);
      if (['COMPLETED', 'CANCELLED'].includes(milestone.status))
        throw new ConflictException('The milestone is closed to new work.');
    }
    if (assigneeId) await this.assertAssignee(tx, project, assigneeId);
    return { workType, projectId, milestoneId, departmentId: project.departmentId, ...result.fields } as const;
  }

  async assignment(tx: Tx, actor: Actor, projectId: string, assignee: string | null) {
    const project = await this.projects.row(tx, actor, projectId, p.edit, true);
    ensureOpen(project);
    if (assignee) await this.assertAssignee(tx, project, assignee);
    return project;
  }

  async assertAssignee(tx: Tx, project: { id: string; departmentId: string; managerId: string; responsibleId: string | null }, assignee: string) {
    await this.projects.employee(tx, project.departmentId, assignee);
    if ([project.managerId, project.responsibleId].includes(assignee)) return;
    const today = businessWorkDay(new Date());
    if (!await tx.projectMember.findFirst({ where: { projectId: project.id, employeeId: assignee, activeSlot: 1,
      startOn: { lte: today }, OR: [{ endOn: null }, { endOn: { gte: today } }] } }))
      throw new BadRequestException('Choose an active member of the project.');
  }
}
