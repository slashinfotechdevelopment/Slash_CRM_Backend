import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { ChangeOrderApprovalsService } from '../../change-orders/services/change-order-approvals.service';
import { latestApprovalRound, paymentApprovalRequirements } from '../../payments/repositories/payment-approval-round.repository';
import { pp } from '../../payments/repositories/payment-audit.repository';
import { parsePolicyConfig } from '../../payments/services/payment-policy.service';
import { executionPermissions as p } from '../../projects/constants/execution-permissions.constants';
import { terminalProjects } from '../../projects/services/project-access.service';
import { optionalScope, type Grants } from '../services/insight-access.service';
import type { QueryContext } from '../utils/insight-query.util';

const operationalPermissions = ['attendance.approve_correction', 'attendance.approve_overtime', 'attendance.approve_wfh',
  pp.verify, pp.approve, p.changeDecide];
export const hasOperationalApprovals = (grants: Grants) => operationalPermissions.some(grants.can);
type Entry = { queue: string; reference: string; createdAt: Date };
const maximum = 5000;
const entries = (queue: string, rows: { id: string; createdAt: Date }[]): Entry[] => {
  if (rows.length > maximum) throw new BadRequestException('The ' + queue + ' queue exceeds the centralized report limit.');
  return rows.map(row => ({ queue, reference: row.id, createdAt: row.createdAt }));
};

@Injectable()
export class OperationalApprovalsRepository {
  constructor(private readonly changes: ChangeOrderApprovalsService) {}

  async read(c: QueryContext) {
    const [attendance, payments, changeOrders] = await Promise.all([
      this.attendance(c), this.payments(c), this.changeOrders(c),
    ]);
    return [...attendance, ...payments, ...changeOrders];
  }

  private async attendance({ tx, actor, grants, access }: QueryContext) {
    const scope = (code: string) => grants.can(code) ? optionalScope(access.people(tx, actor, code)) : null;
    const [corrections, overtime, wfh] = await Promise.all([
      scope('attendance.approve_correction'), scope('attendance.approve_overtime'), scope('attendance.approve_wfh'),
    ]);
    const userId = { not: actor.sub };
    const select = { id: true, createdAt: true };
    const status = 'PENDING' as const;
    const take = maximum + 1;
    const [changes, extensions, remote] = await Promise.all([
      corrections ? tx.attendanceCorrectionRequest.findMany({ where: { userId, user: corrections, status }, select, take }) : [],
      overtime ? tx.attendanceOvertimeRequest.findMany({ where: { userId, user: overtime, status }, select, take }) : [],
      wfh ? tx.attendanceWfhRequest.findMany({ where: { userId, user: wfh, status }, select, take }) : [],
    ]);
    return [...entries('Attendance correction approvals', changes), ...entries('Overtime approvals', extensions),
      ...entries('WFH approvals', remote)];
  }

  private async payments(c: QueryContext) {
    const { tx, actor, grants, access } = c;
    const scope = (code: string) => grants.can(pp.view) && grants.can(code)
      ? optionalScope(access.payments.paymentFilter(tx, actor, code)) : null;
    const [approve, verify] = await Promise.all([scope(pp.approve), scope(pp.verify)]);
    const creatorId = { not: actor.sub };
    const take = maximum + 1;
    const status = 'PENDING_APPROVAL' as const;
    const select = { id: true, createdAt: true };
    const [refund, reversal, batch] = await Promise.all([
      approve ? tx.paymentRefund.findMany({ where: { payment: { AND: [approve, { isSimulated: false }] }, creatorId, status }, select, take }) : [],
      approve ? tx.paymentReversal.findMany({ where: { payment: { AND: [approve, { isSimulated: false }] }, creatorId, status }, select, take }) : [],
      grants.can(pp.approve) && grants.can('execution_training.stipend_view')
        ? optionalScope(access.payments.stipendBatchFilter(tx, actor, pp.approve)) : null,
    ]);
    const stipend = batch ? await tx.stipendDisbursement.findMany({ where: {
      stipend: { enrollment: { placements: { some: { activeSlot: 1, batch } } } }, status, creatorId,
    }, select, take }) : [];
    return [...entries('Refund approvals', refund), ...entries('Reversal approvals', reversal),
      ...entries('Stipend disbursement approvals', stipend),
      ...await this.paymentReviews(c, approve, verify)];
  }

  private async paymentReviews(c: QueryContext, approve: Prisma.PaymentRecordWhereInput | null, verify: Prisma.PaymentRecordWhereInput | null) {
    if (!approve && !verify) return [];
    const { tx, actor } = c;
    const policy = parsePolicyConfig((await tx.paymentPolicy.findUniqueOrThrow({ where: { id: 1 } })).configuration);
    const selected = { id: true, recordedAt: true, status: true, amount: true, paymentMethodId: true, snapshotHash: true,
      verifiedById: true, verifiedAt: true, evidenceMediaId: true, creatorId: true,
      reviews: { where: { actorId: actor.sub }, select: { snapshotHash: true, reason: true } } } as const;
    const [forVerification, forApproval] = await Promise.all([
      verify ? tx.paymentRecord.findMany({ where: { AND: [verify, { status: 'PENDING_VERIFICATION', isSimulated: false }] },
        take: maximum + 1, select: selected }) : [],
      approve ? tx.paymentRecord.findMany({ where: { AND: [approve, { status: { in: ['PENDING_VERIFICATION', 'PENDING_APPROVAL'] },
        isSimulated: false, creatorId: { not: actor.sub }, OR: [{ verifiedById: null }, { verifiedById: { not: actor.sub } }] }] },
        take: maximum + 1, select: selected }) : [],
    ]);
    if (forVerification.length > maximum || forApproval.length > maximum)
      throw new BadRequestException('The payment review queue exceeds the centralized report limit.');
    const result: Entry[] = [];
    const verifiers = new Map(forVerification.map(row => [row.id, row]));
    const approvers = new Map(forApproval.map(row => [row.id, row]));
    for (const [id, row] of new Map([...verifiers, ...approvers])) {
      const verification = verifiers.has(id);
      const approval = approvers.has(id);
      const round = await latestApprovalRound(tx, row, policy);
      if (round.stale) continue;
      const stage = (type: 'verify' | 'approve') => row.reviews.some(review =>
        review.snapshotHash === round.hash && Boolean(review.reason?.startsWith('[VERIFY]')) === (type === 'verify'));
      if (verification && !stage('verify'))
        result.push({ queue: 'Payment verifications', reference: row.id, createdAt: row.recordedAt });
      const { needsVerify } = paymentApprovalRequirements(policy, row);
      if (approval && !stage('approve') && (!needsVerify || row.status === 'PENDING_APPROVAL' && row.verifiedAt))
        result.push({ queue: 'Payment approvals', reference: row.id, createdAt: row.recordedAt });
    }
    return result;
  }

  private async changeOrders({ tx, actor, grants, access }: QueryContext) {
    if (![p.view, p.changeView, p.changeDecide].every(grants.can)) return [];
    const scope = await optionalScope(access.projects.rows(tx, actor, p.changeView, p.changeDecide));
    if (!scope) return [];
    const where = { current: true, status: 'PENDING_APPROVAL', order: { createdById: { not: actor.sub },
      acceptance: null, project: { AND: [scope, { status: { notIn: terminalProjects } }] } } };
    const candidates = await tx.changeOrderRevision.findMany({ where, include: { order: { include: { project: true } } },
      take: maximum + 1 });
    if (candidates.length > maximum) throw new BadRequestException('The Change Order queue exceeds the centralized report limit.');
    const result: Entry[] = [];
    for (const row of candidates) {
      try {
        await this.changes.deciding(tx, actor, row.order.project, row.order, row);
        result.push({ queue: 'Change Order approvals', reference: row.order.number ?? row.order.draftReference, createdAt: row.order.createdAt });
      } catch (error) {
        if (!(error instanceof ConflictException || error instanceof ForbiddenException || error instanceof BadRequestException)) throw error;
      }
    }
    return result;
  }
}
