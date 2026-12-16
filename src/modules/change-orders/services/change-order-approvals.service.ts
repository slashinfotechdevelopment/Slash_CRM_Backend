import { ConflictException, Injectable } from '@nestjs/common';
import type { ChangeOrder, ChangeOrderRevision, Project } from '../../../generated/prisma/client';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { records } from '../../commercial-engagement/utils/acceptance-values.util';
import { QuotationApprovalPolicyService, snapshotRule } from '../../quotations/services/quotation-approval-policy.service';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { ChangeOrderAccessService, changeEditors } from './change-order-access.service';
import { ChangeOrderPricingService } from './change-order-pricing.service';

@Injectable()
export class ChangeOrderApprovalsService {
  constructor(private readonly rules: QuotationApprovalPolicyService, private readonly access: ChangeOrderAccessService,
    private readonly pricing: ChangeOrderPricingService) {}

  async coverage(tx: Tx, project: Project, row: ChangeOrderRevision) {
    const { selected } = this.pricing.assertCommercial(row.draft);
    const rule = await this.rules.evaluate(tx, { currency: project.currency, departmentId: project.departmentId,
      businessTypes: ['DEVELOPMENT'], grandTotal: string(selected.grandTotal), effectiveDiscount: string(selected.effectiveDiscount) });
    const frozen = rule ? snapshotRule(rule) : null;
    const digest = hash(records({ id: row.id, draft: row.draft, rule: frozen }));
    return { rule: frozen, digest };
  }

  async submitting(tx: Tx, actor: Actor, project: Project, order: ChangeOrder, row: ChangeOrderRevision) {
    const result = await this.coverage(tx, project, row);
    const excluded = [...changeEditors(row, order.createdById), actor.sub];
    if (result.rule) {
      const candidates = await tx.user.findMany({ where: { status: 'ACTIVE', deletedAt: null, id: { notIn: excluded },
        authenticationRetiredAt: null, userRoles: { some: { roleId: { in: result.rule.roleIds } } } }, select: { id: true } });
      let eligible = false;
      for (const candidate of candidates) {
        try {
          await this.access.assertReviewer(tx, { sub: candidate.id, userType: 'EMPLOYEE' }, project.id, result.rule.roleIds, excluded);
          eligible = true;
          break;
        } catch (error) {
          if (!(error instanceof ConflictException)) throw error;
        }
      }
      if (!eligible) throw new ConflictException('No eligible independent Change Order approver matches the configured rule.');
    }
    return { ...result, submittedById: actor.sub };
  }

  async deciding(tx: Tx, actor: Actor, project: Project, order: ChangeOrder, row: ChangeOrderRevision) {
    const result = await this.coverage(tx, project, row);
    const submitted = record(row.approval);
    if (row.status !== 'PENDING_APPROVAL' || !result.rule || submitted.digest !== result.digest)
      throw new ConflictException('The submitted approval is stale. Resubmit for approval.');
    const excluded = [...changeEditors(row, order.createdById), string(submitted.submittedById)];
    await this.access.assertReviewer(tx, actor, project.id, result.rule.roleIds, excluded);
    return { ...result, submittedById: string(submitted.submittedById), approvedById: actor.sub, at: new Date().toISOString() };
  }

  async issuing(tx: Tx, project: Project, order: ChangeOrder, row: ChangeOrderRevision) {
    const result = await this.coverage(tx, project, row), approval = record(row.approval);
    if (!result.rule) return { rule: null, digest: result.digest };
    const approvedBy = string(approval.approvedById);
    if (row.status !== 'APPROVED' || approval.digest !== result.digest || !approvedBy)
      throw new ConflictException('Current independent approval is required before issuance.');
    await this.access.assertReviewer(tx, { sub: approvedBy, userType: 'EMPLOYEE' }, project.id, result.rule.roleIds,
      [...changeEditors(row, order.createdById), string(approval.submittedById)]);
    return { ...result, approvedBy };
  }
}
