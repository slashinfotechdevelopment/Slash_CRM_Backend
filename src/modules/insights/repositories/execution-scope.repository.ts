import type { Prisma } from '../../../generated/prisma/client';
import { ExecutionReviewStatus, ProjectStatus, TaskStatus, TrainingBatchStatus } from '../../../generated/prisma/enums';
import { status, type QueryContext } from '../utils/insight-query.util';

export async function projects(c: QueryContext, ...permissions: string[]): Promise<Prisma.ProjectWhereInput> {
  const { access, tx, actor, filters: f, personal } = c;
  const scoped = await access.projects.rows(tx, actor, ...permissions);
  const assignment = personal || f.employee
    ? access.projects.where({ actorId: personal ? actor.sub : f.employee!, scopes: ['ASSIGNED'], departmentIds: [] }) : {};
  return { AND: [scoped, assignment, { id: f.project, departmentId: f.department,
    clientId: f.client, status: status(f.status, ProjectStatus) }] };
}

export async function tasks(c: QueryContext): Promise<Prisma.TaskWhereInput> {
  const { access, tx, actor, grants, filters: f, personal } = c;
  return { AND: [await access.task(tx, actor, grants, personal), {
    assigneeId: personal ? actor.sub : f.employee, departmentId: f.department, projectId: f.project,
    batchId: f.batch, status: status(f.status, TaskStatus),
  }] };
}

export async function work(c: QueryContext, permission?: string): Promise<Prisma.WorkLogWhereInput> {
  const { access, tx, actor, filters: f, personal } = c;
  return { AND: [await access.work.where(tx, actor, permission), {
    employeeId: personal ? actor.sub : f.employee, departmentId: f.department, projectId: f.project,
    batchId: f.batch, status: status(f.status, ExecutionReviewStatus),
  }] };
}

export async function batches(c: QueryContext, kind?: 'COURSE' | 'INTERNSHIP', ...permissions: string[]): Promise<Prisma.TrainingBatchWhereInput> {
  const { access, tx, actor, filters: f, personal, training } = c;
  const scoped = await access.training.where(tx, actor, ...permissions);
  const assignment = personal || f.employee
    ? access.training.scoped({ actorId: personal ? actor.sub : f.employee!, scopes: ['ASSIGNED'], departmentIds: [] }) : {};
  return { AND: [scoped, assignment, { id: f.batch, departmentId: f.department, offeringId: f.offering, planId: f.plan,
    status: status(f.status, TrainingBatchStatus), kind: kind ?? (training === 'courses' ? 'COURSE' :
      training === 'internships' ? 'INTERNSHIP' : undefined) }] };
}
