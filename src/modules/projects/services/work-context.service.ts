import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import type { CatalogGrant } from '../../catalog/services/catalog-access.service';
import { TaskRecordAccessService } from '../../tasks/services/task-record-access.service';
import { buildTaskVisibilityWhere } from '../../tasks/utils/task-visibility.util';
import { choice, idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ensureOpen, ProjectAccessService } from './project-access.service';
import { TrainingWorkContextService, trainingFields, verifyTrainingMatch, workTypes } from '../../training/services/training-work-context.service';
import { optionalId } from '../utils/project-input.util';

export async function lockEmployee(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
}

@Injectable()
export class WorkContextService {
  constructor(private readonly projects: ProjectAccessService, private readonly tasks: TaskRecordAccessService,
    private readonly training: TrainingWorkContextService) {}

  async where(tx: Tx, actor: Actor, permission: string = p.workView): Promise<Prisma.WorkLogWhereInput> {
    const grants = await Promise.all([...new Set([p.workView, permission])].map(code => this.projects.grant(tx, actor, code)));
    let projectScope: Prisma.ProjectWhereInput = { OR: [] };
    try { projectScope = await this.projects.rows(tx, actor); }
    catch (error) { if (!(error instanceof ForbiddenException)) throw error; }
    return { AND: [...grants.map(grant => this.scoped(grant)),
      { OR: [{ projectId: null }, { project: projectScope }] },
      { OR: [{ batchId: null }, { trainingBatch: await this.training.access.visible(tx, actor) }] }] };
  }

  private scoped(grant: CatalogGrant): Prisma.WorkLogWhereInput {
    if (grant.scopes.includes('ALL')) return {};
    const OR: Prisma.WorkLogWhereInput[] = [];
    if (grant.scopes.includes('OWN') || grant.scopes.includes('ASSIGNED')) OR.push({ employeeId: grant.actorId });
    if (grant.scopes.includes('DEPARTMENT')) OR.push({ departmentId: { in: grant.departmentIds } });
    if (grant.scopes.includes('ASSIGNED')) OR.push({ project: this.projects.where({ ...grant, scopes: ['ASSIGNED'] }) });
    if (grant.scopes.includes('ASSIGNED')) OR.push({ trainingBatch: this.training.access.scoped({ ...grant, scopes: ['ASSIGNED'] }) });
    return { OR };
  }

  async row(tx: Tx, actor: Actor, id: string, permission: string) {
    const row = await tx.workLog.findFirst({ where: { id, ...await this.where(tx, actor, permission) },
      include: { intervals: { orderBy: { startedAt: 'asc' } } } });
    if (!row) throw new NotFoundException('Work Log not found.');
    return row;
  }

  async requireTask(tx: Tx, actor: Actor, id: string) {
    const filter = buildTaskVisibilityWhere(await this.tasks.buildActorContext(actor.sub, actor.userType, 'tasks.view'));
    const task = await tx.task.findFirst({ where: { AND: [{ id }, filter] }, select: { id: true, projectId: true, batchId: true } });
    if (!task) throw new NotFoundException('Task is unavailable.');
    if (task.projectId) await this.projects.row(tx, actor, task.projectId);
    if (task.batchId) await this.training.access.batch(tx, actor, task.batchId);
  }

  async destination(tx: Tx, actor: Actor, body: Record<string, unknown>) {
    const grant = await this.projects.grant(tx, actor, p.workWrite);
    const taskId = optionalId(body.taskId), explicitProject = optionalId(body.projectId), explicitMilestone = optionalId(body.milestoneId);
    const taskFilter = taskId ? buildTaskVisibilityWhere(await this.tasks.buildActorContext(actor.sub, actor.userType, 'tasks.view')) : null;
    const discovered = taskId && taskFilter ? await tx.task.findFirst({ where: { id: taskId, AND: [taskFilter] } }) : null;
    if (taskId && !discovered) throw new NotFoundException('Task is unavailable.');
    const projectId = discovered?.projectId ?? explicitProject, milestoneId = discovered?.milestoneId ?? explicitMilestone;
    const workType = choice(body.workType ?? discovered?.workType ?? (projectId ? 'DEVELOPMENT' : 'INTERNAL'),
      workTypes, 'work type');
    if (discovered) {
      verifyTrainingMatch(body, discovered);
      if (workType !== discovered.workType || body.projectId !== undefined && explicitProject !== discovered.projectId ||
          body.milestoneId !== undefined && explicitMilestone !== discovered.milestoneId)
        throw new ConflictException('Task and Work Log contexts must match.');
    }
    const training = await this.training.destination(tx, actor, workType, discovered ?? body, actor.sub, false);
    const project = projectId ? await this.projects.row(tx, actor, projectId, p.view, true) : null;
    if (project) ensureOpen(project);
    if ((workType === 'DEVELOPMENT') !== !!project || (milestoneId && !project))
      throw new BadRequestException('Work context requires a matching Project and milestone.');
    if (milestoneId && project) {
      const milestone = await this.projects.milestone(tx, project.id, milestoneId);
      if (['COMPLETED', 'CANCELLED'].includes(milestone.status))
        throw new ConflictException('This milestone is closed to new work.');
    }
    if (taskId) {
      await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${taskId} FOR UPDATE`;
      const current = await tx.task.findFirst({ where: { id: taskId, AND: [taskFilter!] } });
      if (!current || current.workType !== workType || current.projectId !== projectId || current.milestoneId !== milestoneId ||
          (body.projectId !== undefined && current.projectId !== explicitProject) ||
          (body.milestoneId !== undefined && current.milestoneId !== explicitMilestone))
        throw new ConflictException('Task and Work Log contexts must match.');
      verifyTrainingMatch(discovered!, current);
      if (['COMPLETED', 'CANCELLED', 'ON_HOLD', 'IN_REVIEW'].includes(current.status) ||
          (current.assigneeId ?? current.createdById) !== actor.sub)
        throw new ConflictException('The Task is unavailable for your new work.');
    }
    const departmentId = project?.departmentId ?? training.departmentId ?? discovered?.departmentId ??
      (body.departmentId ? idText(body.departmentId) : await this.tasks.resolveUserDepartment(actor.sub));
    if (body.departmentId && departmentId !== idText(body.departmentId)) throw new BadRequestException('Work department does not match.');
    if (!grant.scopes.includes('ALL') && !grant.departmentIds.includes(departmentId))
      throw new ForbiddenException('The work department is outside your scope.');
    await this.projects.employee(tx, departmentId, actor.sub);
    return { employeeId: actor.sub, workType, projectId, milestoneId, taskId, departmentId,
      ...trainingFields(training.fields) };
  }
}
