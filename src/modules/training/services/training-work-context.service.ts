import { ConflictException, Injectable } from '@nestjs/common';
import type { ExecutionWorkType, Prisma, Task, TrainingBatch } from '../../../generated/prisma/client';
import { optionalId } from '../../projects/utils/project-input.util';
import { bad } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { batchOpen, TrainingAccessService } from './training-access.service';
import { trainingPermissions as p } from '../constants/training-permissions.constants';

export const trainingIds = ['offeringId', 'batchId', 'sessionId', 'topicId', 'placementId', 'activityId'] as const;
export type TrainingInput = Partial<Record<typeof trainingIds[number], string | null>>;
type TrainingFields = Pick<Task, typeof trainingIds[number] | 'trainingKind'>;
export const workTypes = ['INTERNAL', 'DEVELOPMENT', 'COURSE', 'INTERNSHIP'] as const;
export const isTraining = (type?: string): type is 'COURSE' | 'INTERNSHIP' => type === 'COURSE' || type === 'INTERNSHIP';

export function trainingFields(row: Partial<TrainingFields>): TrainingFields {
  return { trainingKind: row.trainingKind ?? null, offeringId: row.offeringId ?? null, batchId: row.batchId ?? null,
    sessionId: row.sessionId ?? null, topicId: row.topicId ?? null, placementId: row.placementId ?? null,
    activityId: row.activityId ?? null };
}

export function mergedTraining(before: Task, input: TrainingInput & { workType?: string }): TrainingInput {
  const type = input.workType ?? before.workType;
  const switched = type !== before.workType || input.offeringId !== undefined && input.offeringId !== before.offeringId;
  const moved = switched || input.batchId !== undefined && input.batchId !== before.batchId;
  return { offeringId: input.offeringId !== undefined ? input.offeringId : switched ? null : before.offeringId,
    batchId: input.batchId !== undefined ? input.batchId : switched ? null : before.batchId,
    ...Object.fromEntries(trainingIds.slice(2).map(key => [key, input[key] !== undefined ? input[key] : moved || key === 'topicId' && input.sessionId !== undefined && input.sessionId !== before.sessionId ? null : before[key]])) };
}

@Injectable()
export class TrainingWorkContextService {
  constructor(readonly access: TrainingAccessService) {}

  async taskVisibility(tx: Tx, actor: Actor): Promise<Prisma.TaskWhereInput> {
    return { OR: [{ batchId: null }, { trainingBatch: await this.access.visible(tx, actor) }] };
  }

  async filter(tx: Tx, actor: Actor, input: TrainingInput & { workType?: string }): Promise<Prisma.TaskWhereInput> {
    if (!isTraining(input.workType) && input.workType && trainingIds.some(key => input[key])) return bad('training work type');
    if (trainingIds.slice(2).some(key => input[key]) && !input.batchId) return bad('batch for the related Task context');
    const batch = input.batchId ? await this.access.batch(tx, actor, input.batchId) : null;
    if (batch) {
      if (input.workType && batch.kind !== input.workType || input.offeringId && batch.offeringId !== input.offeringId)
        return bad('matching batch, offering and work type');
      await this.children(tx, batch, input);
    }
    return { AND: [await this.taskVisibility(tx, actor), {
      workType: batch?.kind ?? (isTraining(input.workType) ? input.workType : { in: ['COURSE', 'INTERNSHIP'] }),
      ...Object.fromEntries(trainingIds.filter(key => input[key]).map(key => [key, input[key]])),
    }] };
  }

  async destination(tx: Tx, actor: Actor, workType: ExecutionWorkType, input: Record<string, unknown>,
    employeeId: string | null, writeTask: boolean) {
    const context = Object.fromEntries(trainingIds.map(key => [key, optionalId(input[key])])) as TrainingInput;
    if (!isTraining(workType)) {
      if (trainingIds.some(key => context[key])) bad('training context only for Course and Internship work');
      return { departmentId: null, fields: trainingFields({}) };
    }
    if (input.projectId || input.milestoneId || !context.batchId || !context.offeringId) bad('batch and offering for training work');
    const batch = await this.access.batch(tx, actor, context.batchId, writeTask ? p.work : p.view, true);
    batchOpen(batch);
    if (batch.kind !== workType || batch.offeringId !== context.offeringId) bad('matching training batch and offering');
    await this.children(tx, batch, context);
    if (employeeId) await this.assignee(tx, batch, employeeId);
    return { departmentId: batch.departmentId, fields: trainingFields({ ...context, trainingKind: workType }) };
  }

  async assignment(tx: Tx, actor: Actor, batchId: string, employeeId: string | null) {
    const batch = await this.access.batch(tx, actor, batchId, p.work, true);
    batchOpen(batch);
    if (employeeId) await this.assignee(tx, batch, employeeId);
    return batch;
  }

  async labels<T extends Pick<Task, 'batchId' | 'sessionId' | 'topicId' | 'activityId' | 'placementId'>>(tx: Tx, actor: Actor, tasks: T[]) {
    const ids = [...new Set(tasks.flatMap(row => row.batchId ? [row.batchId] : []))];
    if (!ids.length) return tasks;
    const batches = await tx.trainingBatch.findMany({ where: { AND: [await this.access.visible(tx, actor), { id: { in: ids } }] },
      select: { id: true, code: true, name: true, kind: true, catalog: true } });
    const allowed = batches.map(row => row.id);
    const select = { id: true, title: true } as const;
    const [sessions, topics, activities, placements] = await Promise.all([
      tx.trainingSession.findMany({ where: { id: { in: tasks.flatMap(row => row.sessionId ? [row.sessionId] : []) },
        batchId: { in: allowed } }, select }),
      tx.trainingTopic.findMany({ where: { id: { in: tasks.flatMap(row => row.topicId ? [row.topicId] : []) },
        batchId: { in: allowed } }, select }),
      tx.trainingActivity.findMany({ where: { id: { in: tasks.flatMap(row => row.activityId ? [row.activityId] : []) },
        batchId: { in: allowed } }, select }),
      tx.trainingPlacement.findMany({ where: { id: { in: tasks.flatMap(row => row.placementId ? [row.placementId] : []) },
        batchId: { in: allowed } }, select: { id: true, enrollment: { select: { participant: { select: { name: true } } } } } }),
    ]);
    return tasks.map(task => {
      if (!task.batchId) return task;
      const batch = batches.find(row => row.id === task.batchId);
      if (!batch) return { ...task, ...trainingFields({}), training: null };
      const enrollment = placements.find(row => row.id === task.placementId);
      return { ...task, training: { batch, session: sessions.find(row => row.id === task.sessionId),
        topic: topics.find(row => row.id === task.topicId), activity: activities.find(row => row.id === task.activityId),
        enrollment: enrollment ? { id: enrollment.id, participant: enrollment.enrollment.participant } : undefined } };
    });
  }

  private async assignee(tx: Tx, batch: TrainingBatch, employeeId: string) {
    await this.access.employee(tx, batch.departmentId, employeeId);
  }

  private async children(tx: Tx, batch: TrainingBatch, context: TrainingInput) {
    const { id: batchId, kind } = batch;
    if (kind === 'COURSE' && context.activityId || kind === 'INTERNSHIP' && (context.sessionId || context.topicId))
      bad('related context for this work type');
    if (context.sessionId) {
      const row = await tx.trainingSession.findUnique({ where: { id_batchId: { id: context.sessionId, batchId } } });
      if (!row || context.topicId && context.topicId !== row.topicId) bad('matching batch session and topic');
    }
    if (context.placementId) await this.access.placement(tx, batchId, context.placementId);
    if (context.topicId && !await tx.trainingTopic.findUnique({ where: { id_batchId: { id: context.topicId, batchId } } }))
      bad('batch syllabus topic');
    if (context.activityId && !await tx.trainingActivity.findUnique({ where: { id_batchId: { id: context.activityId, batchId } } }))
      bad('batch internship activity');
  }
}

export function verifyTrainingMatch(input: Record<string, unknown>, row: TrainingFields) {
  if (trainingIds.some(key => input[key] !== undefined && optionalId(input[key]) !== row[key]))
    throw new ConflictException('Task and Work Log training contexts must match.');
}
