import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { DealAccessService } from '../../deals/services/deal-access.service';
import { ProjectAccessService } from '../../projects/services/project-access.service';
import { QuotationAccessService } from '../../quotations/services/quotation-access.service';
import { D, fixed } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { choice, idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { TrainingAccessService } from '../../training/services/training-access.service';
import { BillingAccessService } from './billing-access.service';

type Filters = Prisma.BillingAgreementLineWhereInput[];
const relatedKinds = ['CLIENT', 'DEAL', 'QUOTATION', 'PROJECT', 'TRAINING_BATCH', 'ENROLLMENT'] as const;
type Kind = typeof relatedKinds[number];

@Injectable()
export class BillingRelatedService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly deals: DealAccessService, private readonly quotations: QuotationAccessService, private readonly projects: ProjectAccessService,
    private readonly training: TrainingAccessService) {}

  get(actor: Actor, rawKind: string, rawId: string) {
    const kind = choice(rawKind, relatedKinds, 'billing relation');
    const id = idText(rawId);
    return this.txs.db.$transaction(async tx => {
      const visible = await this.access.agreementFilter(tx, actor);
      const filters = await this.lines(tx, actor, kind, id);
      const where: Prisma.BillingAgreementLineWhereInput = { agreement: visible, OR: filters };
      const [total, details] = await Promise.all([
        tx.billingAgreementLine.aggregate({ where, _sum: { total: true, reserved: true, billed: true, reduction: true } }),
        tx.billingAgreementLine.findMany({ where, distinct: ['agreementId'], take: 50,
          orderBy: { agreementId: 'asc' }, select: { agreement: { select: { id: true, source: true, originKey: true } } } }),
      ]);
      const values = total._sum;
      return { source: fixed(D(values.total ?? 0)), reserved: fixed(D(values.reserved ?? 0)), issued: fixed(D(values.billed ?? 0)),
        reduction: fixed(D(values.reduction ?? 0)), remaining: fixed(D(values.total ?? 0).minus(values.reserved ?? 0)
          .minus(values.billed ?? 0).minus(values.reduction ?? 0)), agreements: details.map(row => row.agreement) };
    });
  }

  private async lines(tx: Tx, actor: Actor, kind: Kind, id: string): Promise<Filters> {
    if (kind === 'CLIENT') return [{ agreement: { clientId: id } }];
    if (kind === 'DEAL') {
      await this.deals.row(tx, actor, id);
      return [{ agreement: { dealId: id } }];
    }
    if (kind === 'QUOTATION') {
      await this.quotations.row(tx, actor, id);
      return [{ agreement: { acceptance: { quotationId: id } } }];
    }
    if (kind === 'PROJECT') {
      await this.projects.row(tx, actor, id);
      const rows = await tx.projectAllocation.findMany({ where: { projectId: id },
        select: { acceptanceId: true, lineKey: true, dealRevenueId: true } });
      return [{ agreement: { projectId: id } }, { agreement: { change: { order: { projectId: id } } } },
        ...rows.flatMap<Prisma.BillingAgreementLineWhereInput>(row => row.acceptanceId ? [
          { agreement: { acceptanceId: row.acceptanceId }, lineKey: row.lineKey },
        ] : row.dealRevenueId ? [{ agreement: { dealId: row.dealRevenueId } }] : [])];
    }
    if (kind === 'ENROLLMENT') {
      const row = await tx.trainingEnrollment.findFirst({ where: { id,
        placements: { some: { activeSlot: 1, batch: await this.training.where(tx, actor) } } },
        select: { id: true, acceptanceId: true, acceptanceLine: true, dealRevenueId: true, financialType: true } });
      if (!row) throw new NotFoundException('The enrollment is unavailable.');
      if (row.financialType === 'FREE' || row.financialType === 'STIPEND_BASED') return [];
      return enrollmentLines(row);
    }
    await this.training.batch(tx, actor, id);
    const enrollments = await tx.trainingEnrollment.findMany({ where: {
      placements: { some: { batchId: id, activeSlot: 1 } }, OR: [{ financialType: null }, { financialType: 'FEE_BASED' }],
    }, select: { id: true, acceptanceId: true, acceptanceLine: true, dealRevenueId: true } });
    return enrollments.flatMap(enrollmentLines);
  }
}

function enrollmentLines(row: { id: string; acceptanceId: string | null; acceptanceLine: string | null; dealRevenueId: string | null }): Filters {
  return row.acceptanceId ? [{ agreement: { acceptanceId: row.acceptanceId }, lineKey: row.acceptanceLine ?? '' }] :
    row.dealRevenueId ? [{ agreement: { dealId: row.dealRevenueId } }] : [{ agreement: { enrollmentId: row.id } }];
}