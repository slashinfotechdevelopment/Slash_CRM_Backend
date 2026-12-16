import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BillingAccessService } from '../../billing/services/billing-access.service';
import { CatalogAccessService } from '../../catalog/services/catalog-access.service';
import { ClientAccessService } from '../../clients/services/client-access.service';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { LeadReadsService } from '../../leads/services/lead-reads.service';
import { leaveReviewBlock } from '../../leave/utils/leave-review-policy.util';
import { PaymentAccessService } from '../../payments/services/payment-access.service';
import { ProjectAccessService } from '../../projects/services/project-access.service';
import { WorkContextService } from '../../projects/services/work-context.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { quotationPermissions } from '../../quotations/constants/quotation-permissions.constants';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { SupportAccessService } from '../../support/services/support-access.service';
import { TrainingAccessService } from '../../training/services/training-access.service';
import type { EventRef } from '../repositories/notification-events.repository';
import type { RecordContext } from './notification-records.service';

@Injectable()
export class NotificationRecordAccessService {
  constructor(private readonly grants: CatalogAccessService, private readonly clients: ClientAccessService,
    private readonly leads: LeadReadsService, private readonly deals: DealAccessService, private readonly projects: ProjectAccessService,
    private readonly work: WorkContextService, private readonly training: TrainingAccessService, private readonly quotations: QuotationAccessService,
    private readonly billing: BillingAccessService, private readonly payments: PaymentAccessService, private readonly support: SupportAccessService) {}

  async allowed(tx: Tx, actor: Actor, event: EventRef, context: RecordContext) {
    try { return await this.visible(tx, actor, event, context); }
    catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) return false;
      throw error;
    }
  }

  async leaveApprovalAllowed(tx: Tx, actor: Actor, id: string) {
    const request = await tx.leaveRequest.findUnique({ where: { id }, select: { userId: true, status: true } });
    if (!request || leaveReviewBlock(request.status, request.userId, actor.sub)) return false;

    try {
      const grant = await this.grants.resolve(tx, actor, 'leave.approve', 'execution');
      if (grant.scopes.includes('ALL')) return true;
      if (grant.scopes.includes('DEPARTMENT') && await this.departmentMember(tx, request.userId, grant.departmentIds)) return true;
      if (!grant.scopes.includes('ASSIGNED')) return false;
      return Boolean(await tx.leaveApproval.count({ where: {
        leaveRequestId: id, approverUserId: actor.sub, decision: 'PENDING', level: 1,
      } }));
    } catch (error) {
      if (error instanceof ForbiddenException) return false;
      throw error;
    }
  }

  async destination(tx: Tx, actor: Actor, event: EventRef, context: RecordContext) {
    if (event.module !== 'leave') return context.path;
    if (context.requesterId === actor.sub) return '/leave/my';
    if (!await this.leaveApprovalAllowed(tx, actor, context.id)) return '';
    if (actor.userType === 'SUPER_ADMIN') return '/leave/approvals';
    // Match the existing Leave Approvals route's role guard.
    const routeRole = await tx.userRole.count({ where: { userId: actor.sub, role: {
      code: { in: ['ADMIN', 'HR', 'PROJECT_MANAGER'] }, status: 'ACTIVE', deletedAt: null,
    } } });
    return routeRole ? '/leave/approvals' : '';
  }

  private departmentMember(tx: Tx, userId: string, departmentIds: string[]) {
    return tx.userDepartment.count({ where: {
      userId, departmentId: { in: departmentIds }, department: { status: 'ACTIVE', deletedAt: null },
    } });
  }

  private async visible(tx: Tx, actor: Actor, event: EventRef, context: RecordContext) {
    const id = context.id;
    switch (event.module) {
      case 'leads': return Boolean(await tx.lead.count({ where: { id, ...await this.leads.buildLeadVisibilityWhere(actor.sub, actor.userType, 'leads.view', tx) } }));
      case 'deals': return Boolean(await this.deals.row(tx, actor, id));
      case 'clients': return Boolean(await this.clients.parent(tx, actor, id));
      case 'tasks':
        await this.grants.resolve(tx, actor, 'tasks.view', 'execution');
        await this.work.requireTask(tx, actor, id);
        return true;
      case 'projects': return Boolean(await this.projects.row(tx, actor, id));
      case 'work_logs': return Boolean(await tx.workLog.count({ where: { id, ...await this.work.where(tx, actor) } }));
      case 'training': return Boolean(context.batchId && await this.training.batch(tx, actor, context.batchId));
      case 'support': return Boolean(await this.support.ticket(tx, actor, id));
      case 'quotations': {
        const row = await this.quotations.row(tx, actor, id);
        if (!event.sourceId) return true;
        const selected = await tx.quotationRevision.findFirst({ where: { id: event.sourceId, quotationId: id }, select: { current: true } });
        return !!selected && (selected.current || await this.quotations.allowed(tx, actor, quotationPermissions.history, row));
      }
      case 'agreements': return Boolean(await tx.billingAgreement.count({ where: { id, ...await this.billing.agreementFilter(tx, actor) } }));
      case 'billing': return Boolean(await tx.billingInvoice.count({ where: { id, ...await this.billing.invoiceFilter(tx, actor) } }));
      case 'payments': return Boolean(await tx.paymentRecord.count({ where: { id, ...await this.payments.paymentFilter(tx, actor) } }));
      case 'attendance': return this.peopleRecord(tx, actor, context, 'attendance.view');
      case 'leave': return this.peopleRecord(tx, actor, context, 'leave.view_requests', 'leave.apply');
      default: return false;
    }
  }

  private async peopleRecord(tx: Tx, actor: Actor, context: RecordContext, code: string, ownCode = code) {
    if (actor.userType === 'SUPER_ADMIN') return true;
    if (actor.sub === context.ownerId) {
      const deny = await tx.userPermission.findFirst({ where: { userId: actor.sub, effect: 'DENY',
        permission: { code: { in: [code, ownCode] }, status: 'ACTIVE' } }, select: { userId: true } });
      if (deny) return false;
      if (code === 'attendance.view') return true;
      const grant = await this.grants.resolve(tx, actor, ownCode, 'execution');
      return grant.scopes.includes('ALL') || grant.scopes.includes('OWN') || grant.scopes.includes('ASSIGNED');
    }
    const grant = await this.grants.resolve(tx, actor, code, 'execution');
    if (grant.scopes.includes('ALL')) return true;
    return !!context.ownerId && grant.scopes.includes('DEPARTMENT') &&
      Boolean(await this.departmentMember(tx, context.ownerId, grant.departmentIds));
  }
}
