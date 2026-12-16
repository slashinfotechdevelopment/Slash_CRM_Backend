import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, dateOnly, idText, nullableText, object, optionalBool, requiredText } from '../../settings/utils/settings-input.util';
import { TaskRecordAccessService } from '../../tasks/services/task-record-access.service';
import { buildTaskVisibilityWhere } from '../../tasks/utils/task-visibility.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { batchOpen, TrainingAccessService, trainingHistory } from './training-access.service';
import { amount } from './training-commercial.service';
import { enrollmentEnd } from '../repositories/training-conflicts.repository';
import { isoDay, trainingDay } from '../utils/training-dates.util';
import { trainingPermissions as p } from '../constants/training-permissions.constants';

const activityKinds = { COURSE: ['EXERCISE', 'ASSIGNMENT', 'PRACTICAL'],
  INTERNSHIP: ['WORK', 'OBJECTIVE', 'PRACTICAL', 'REPORT'] } as const;
const submissionStatuses = ['PENDING', 'SUBMITTED', 'REVISION_REQUESTED', 'COMPLETED'] as const;
const submissionChanges: Record<typeof submissionStatuses[number], readonly typeof submissionStatuses[number][]> = {
  PENDING: ['PENDING', 'SUBMITTED'], SUBMITTED: ['SUBMITTED', 'REVISION_REQUESTED', 'COMPLETED'],
  REVISION_REQUESTED: ['REVISION_REQUESTED', 'SUBMITTED'], COMPLETED: [],
};

@Injectable()
export class TrainingLearningService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: TrainingAccessService, private readonly tasks: TaskRecordAccessService) {}

  read(actor: Actor, batchId: string, placementId?: string) {
    return this.txs.db.$transaction(async tx => {
      await this.access.batch(tx, actor, batchId);
      if (placementId) await this.access.placement(tx, batchId, placementId);
      const [topics, activities, assessments, submissions, evaluations] = await Promise.all([
        tx.trainingTopic.findMany({ where: { batchId }, orderBy: { position: 'asc' } }),
        tx.trainingActivity.findMany({ where: { batchId }, orderBy: { createdAt: 'asc' } }),
        tx.trainingAssessment.findMany({ where: { batchId }, orderBy: { createdAt: 'asc' } }),
        placementId ? tx.trainingSubmission.findMany({ where: { batchId, placementId } }) : [],
        placementId ? tx.trainingEvaluation.findMany({ where: { batchId, placementId } }) : [],
      ]);
      return { topics, activities, assessments, submissions, evaluations };
    });
  }

  topic(actor: Actor, batchId: string, id: string, input: unknown) {
    const body = object(input, ['covered', 'reason']);
    const covered = optionalBool(body.covered), reason = requiredText(body.reason, 'coverage explanation', 2000);
    return this.txs.write(async tx => {
      batchOpen(await this.access.batch(tx, actor, batchId, p.learning, true));
      const prior = await tx.trainingTopic.findUnique({ where: { id_batchId: { id, batchId } } });
      if (!prior) throw new NotFoundException('Syllabus topic is unavailable.');
      const row = await tx.trainingTopic.update({ where: { id }, data: { coveredAt: covered ? new Date() : null,
        coveredById: covered ? actor.sub : null } });
      await trainingHistory(tx, actor, batchId, 'TOPIC_COVERAGE', { topicId: id, covered, reason,
        previous: prior.coveredAt?.toISOString() ?? null });
      return row;
    });
  }

  activity(actor: Actor, batchId: string, input: unknown) {
    const body = object(input, ['title', 'kind', 'instructions', 'required', 'dueOn', 'topicId', 'supervisionTaskId']);
    const title = requiredText(body.title, 'activity title', 180), instructions = requiredText(body.instructions, 'activity instructions', 12000);
    const dueOn = body.dueOn ? dateOnly(body.dueOn, 'activity due date') : null;
    const topicId = body.topicId ? idText(body.topicId) : null;
    const supervisionTaskId = body.supervisionTaskId ? idText(body.supervisionTaskId) : null;
    return this.txs.write(async tx => {
      const batch = await this.access.batch(tx, actor, batchId, p.learning, true);
      batchOpen(batch);
      const kind = choice(body.kind, activityKinds[batch.kind], 'activity type');
      if (dueOn && (dueOn < batch.plannedStart || dueOn > batch.plannedEnd)) bad('activity due date within the batch');
      if (topicId && !await tx.trainingTopic.findUnique({ where: { id_batchId: { id: topicId, batchId } } })) bad('batch topic');
      if (supervisionTaskId) {
        await this.access.batch(tx, actor, batchId, p.work);
        const scope = buildTaskVisibilityWhere(await this.tasks.buildActorContext(actor.sub, actor.userType, 'tasks.view'));
        if (!await tx.task.findFirst({ where: { id: supervisionTaskId, batchId, AND: [scope] } }))
          bad('visible centralized Task in this batch');
      }
      const row = await tx.trainingActivity.create({ data: { batchId, kind, title, instructions, dueOn,
        topicId, supervisionTaskId, required: optionalBool(body.required) } });
      await trainingHistory(tx, actor, batchId, 'ACTIVITY_CREATED', { activityId: row.id });
      return row;
    });
  }

  submission(actor: Actor, batchId: string, activityId: string, placementId: string, input: unknown) {
    const body = object(input, ['status', 'evidence', 'feedback']);
    const status = choice(body.status, submissionStatuses, 'submission status');
    const evidence = nullableText(body.evidence, 'textual evidence', 12000);
    const feedback = nullableText(body.feedback, 'review feedback', 8000);
    return this.txs.write(async tx => {
      await this.writable(tx, actor, batchId, placementId);
      if (!await tx.trainingActivity.findUnique({ where: { id_batchId: { id: activityId, batchId } } }))
        throw new NotFoundException('Activity is unavailable.');
      const where = { placementId_activityId: { placementId, activityId } };
      const prior = await tx.trainingSubmission.findUnique({ where });
      if (!submissionChanges[prior?.status ?? 'PENDING'].includes(status))
        throw new ConflictException('This activity status transition is unavailable.');
      const reviewing = status === 'REVISION_REQUESTED' || status === 'COMPLETED';
      if (reviewing && (!feedback || evidence !== undefined)) bad('review feedback while preserving submitted evidence');
      if (status === 'SUBMITTED' && !(evidence ?? prior?.evidence) &&
        !(prior && await tx.trainingDocument.count({ where: { submissionId: prior.id, media: { scanStatus: 'CLEAN',
          status: 'ACTIVE', deletedAt: null } } }))) bad('textual evidence or a verified attachment');
      const row = await tx.trainingSubmission.upsert({ where,
        create: { placementId, activityId, batchId, status, evidence },
        update: { status, evidence: reviewing ? undefined : evidence, feedback: reviewing ? feedback : undefined,
          reviewedById: reviewing ? actor.sub : undefined },
      });
      await trainingHistory(tx, actor, batchId, 'ACTIVITY_' + status,
        { submissionId: row.id, from: prior?.status ?? null, feedback: reviewing ? feedback ?? null : null,
          previousEvidence: !reviewing && evidence !== undefined ? prior?.evidence ?? null : null });
      return row;
    });
  }

  assessment(actor: Actor, batchId: string, input: unknown) {
    const body = object(input, ['title', 'maximum', 'required']);
    const title = requiredText(body.title, 'assessment title', 180), maximum = amount(body.maximum);
    if (!maximum.gt(0)) bad('positive maximum marks');
    return this.txs.write(async tx => {
      batchOpen(await this.access.batch(tx, actor, batchId, p.learning, true));
      const row = await tx.trainingAssessment.create({ data: { batchId, title, maximum, required: optionalBool(body.required) } });
      await trainingHistory(tx, actor, batchId, 'ASSESSMENT_CREATED', { assessmentId: row.id });
      return row;
    });
  }

  evaluation(actor: Actor, batchId: string, assessmentId: string, placementId: string, input: unknown) {
    const body = object(input, ['marks', 'grade', 'feedback', 'evaluatedOn', 'reason']);
    const marks = amount(body.marks), evaluatedOn = dateOnly(body.evaluatedOn, 'evaluation date');
    const grade = nullableText(body.grade, 'grade', 40) ?? null, feedback = nullableText(body.feedback, 'evaluation feedback', 8000) ?? null;
    return this.txs.write(async tx => {
      const { batch, placement, end } = await this.writable(tx, actor, batchId, placementId);
      if (evaluatedOn < placement.startsOn || evaluatedOn > end || evaluatedOn > trainingDay(new Date(), batch.timezone))
        bad('evaluation date within the elapsed placement');
      const assessment = await tx.trainingAssessment.findUnique({ where: { id_batchId: { id: assessmentId, batchId } } });
      if (!assessment || marks.gt(assessment.maximum)) bad('assessment marks within the assessed maximum');
      const where = { placementId_assessmentId: { placementId, assessmentId } };
      const prior = await tx.trainingEvaluation.findUnique({ where });
      const reason = prior ? requiredText(body.reason, 'evaluation correction reason', 2000) : null;
      const data = { marks, grade, feedback, evaluatedOn, evaluatorId: actor.sub };
      const row = await tx.trainingEvaluation.upsert({ where, create: { batchId, placementId, assessmentId, ...data }, update: data });
      await trainingHistory(tx, actor, batchId, prior ? 'EVALUATION_CORRECTED' : 'EVALUATION_RECORDED', {
        evaluationId: row.id, reason, previous: prior ? { marks: prior.marks.toFixed(2), grade: prior.grade,
          feedback: prior.feedback, evaluatedOn: isoDay(prior.evaluatedOn), evaluatorId: prior.evaluatorId } : null,
      });
      return row;
    });
  }

  private async writable(tx: Tx, actor: Actor, batchId: string, placementId: string) {
    const batch = await this.access.batch(tx, actor, batchId, p.learning, true);
    if (['CLOSED', 'CANCELLED'].includes(batch.status)) throw new ConflictException('This batch has been finalized.');
    const placement = await this.access.placement(tx, batchId, placementId);
    const enrollment = await tx.trainingEnrollment.findUniqueOrThrow({ where: { id: placement.enrollmentId },
      select: { endsOn: true, completedOn: true } });
    if (enrollment.completedOn) throw new ConflictException('Learning evidence for finalized completion cannot change.');
    const end = placement.endsOn ?? await enrollmentEnd(tx, placement.enrollmentId, enrollment.endsOn);
    return { batch, placement, end };
  }
}
