import type { Prisma, TrainingBatch } from '../../../generated/prisma/client';
import { D } from '../../quotations/utils/quotation-calculation.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { attendancePercent, progressAttendance, type AttendanceStats } from '../services/training-attendance.service';

export const progressInclude = { enrollment: { select: { endsOn: true, completedOn: true, result: true,
  certificateEligible: true, participant: { select: { id: true, name: true } },
  changes: { where: { kind: 'EXTENSION' }, orderBy: { effectiveOn: 'desc' }, take: 1, select: { effectiveOn: true } },
} } } satisfies Prisma.TrainingPlacementInclude;
type Placement = Prisma.TrainingPlacementGetPayload<{ include: typeof progressInclude }>;
type Assessment = { id: string; required: boolean; maximum: Prisma.Decimal };
type Evaluation = { assessmentId: string; marks: Prisma.Decimal };

export function calculateProgress(batch: TrainingBatch, attendance: AttendanceStats, topics: number, covered: number,
  activities: { required: boolean; completed: boolean }[], assessments: Assessment[], evaluations: Evaluation[]) {
  const scores = new Map(evaluations.map(row => [row.assessmentId, row.marks]));
  const scored = assessments.filter(row => row.required || scores.has(row.id));
  const maximum = scored.reduce((sum, row) => sum.plus(row.maximum), D());
  const marks = scored.reduce((sum, row) => sum.plus(scores.get(row.id) ?? 0), D());
  const percent = maximum.gt(0) ? marks.div(maximum).times(100).toNumber() : null;
  const present = attendancePercent(attendance), unmet: string[] = [];
  if (batch.minimumAttendance > 0 && (present ?? 0) < batch.minimumAttendance) unmet.push('ATTENDANCE');
  if (batch.requireActivities && activities.some(row => row.required && !row.completed)) unmet.push('ACTIVITIES');
  if (batch.requireSyllabus && (topics === 0 || covered < topics)) unmet.push('SYLLABUS');
  if (assessments.some(row => row.required && !scores.has(row.id)) ||
      batch.minimumEvaluation > 0 && (percent ?? 0) < batch.minimumEvaluation) unmet.push('EVALUATION');
  return { attendance: { ...attendance, percent: present }, syllabus: { covered, topics },
    activities: { completed: activities.filter(row => row.completed).length, total: activities.length },
    evaluations: { recorded: scores.size, total: assessments.length, marks: marks.toFixed(2), maximum: maximum.toFixed(2), percent },
    eligible: !unmet.length, unmet };
}

type Progress = ReturnType<typeof calculateProgress>;

function groupBy<T>(items: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item), group = groups.get(id) ?? [];
    group.push(item);
    groups.set(id, group);
  }
  return groups;
}

export async function placementProgressPage(tx: Tx, placements: Placement[], batches: Map<string, TrainingBatch>) {
  const finished = [...new Set(placements.flatMap(row => row.enrollment.completedOn ? [row.enrollmentId] : []))];
  const evidence = finished.length ? await tx.auditLog.findMany({ where: {
    module: 'execution', entityType: 'TrainingCompletionEvidence', entityId: { in: finished },
  }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { entityId: true, newValues: true } }) : [];
  const recorded = groupBy(evidence, row => row.entityId ?? '');
  const metrics = new Map<string, Progress>();
  for (const row of placements) {
    const evidence = recorded.get(row.enrollmentId)?.[0]?.newValues as { metrics?: ({ placementId: string } & Progress)[] } | null;
    const frozen = row.enrollment.completedOn ? evidence?.metrics?.find(value => value.placementId === row.id) : undefined;
    if (frozen) metrics.set(row.id, frozen);
  }
  const windows = placements.filter(row => !metrics.has(row.id)).map(row => ({ id: row.id, batchId: row.batchId, start: row.startsOn,
    end: row.endsOn ?? row.enrollment.completedOn ?? row.enrollment.changes[0]?.effectiveOn ?? row.enrollment.endsOn,
  }));
  if (windows.length) {
    const batchId = { in: [...new Set(windows.map(row => row.batchId))] };
    const placementId = { in: windows.map(row => row.id) };
    const [attendance, topics, activities, submissions, assessments, evaluations] = await Promise.all([
      progressAttendance(tx, batches, windows),
      tx.trainingTopic.groupBy({ by: ['batchId', 'coveredAt'], where: { batchId }, _count: true }),
      tx.trainingActivity.findMany({ where: { batchId }, select: { batchId: true, id: true, dueOn: true, required: true } }),
      tx.trainingSubmission.findMany({ where: { placementId, status: 'COMPLETED' }, select: { placementId: true, activityId: true } }),
      tx.trainingAssessment.findMany({ where: { batchId }, select: { batchId: true, id: true, required: true, maximum: true } }),
      tx.trainingEvaluation.findMany({ where: { placementId }, select: { placementId: true, assessmentId: true, marks: true } }),
    ]);
    const topicGroups = groupBy(topics, row => row.batchId);
    const activityGroups = groupBy(activities, row => row.batchId);
    const assessmentGroups = groupBy(assessments, row => row.batchId);
    const evaluationGroups = groupBy(evaluations, row => row.placementId);
    const completed = new Set(submissions.map(row => row.placementId + '/' + row.activityId));
    for (const row of windows) {
      const topic = topicGroups.get(row.batchId) ?? [];
      const relevant = (activityGroups.get(row.batchId) ?? []).filter(a => !a.dueOn || a.dueOn >= row.start && a.dueOn <= row.end);
      metrics.set(row.id, calculateProgress(batches.get(row.batchId)!, attendance.get(row.id)!,
        topic.reduce((sum, item) => sum + item._count, 0), topic.reduce((sum, item) => sum + (item.coveredAt ? item._count : 0), 0),
        relevant.map(item => ({ required: item.required, completed: completed.has(row.id + '/' + item.id) })),
        assessmentGroups.get(row.batchId) ?? [], evaluationGroups.get(row.id) ?? []));
    }
  }
  return placements.map(row => {
    const { changes: _changes, ...enrollment } = row.enrollment;
    return { placementId: row.id, ...enrollment, ...metrics.get(row.id)!, batchId: row.batchId };
  });
}
