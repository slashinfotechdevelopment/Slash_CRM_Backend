import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { BillingKind } from '../../../generated/prisma/enums';
import { ProjectAccessService } from '../../projects/services/project-access.service';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { statutory } from '../utils/billing-values.util';

@Injectable()
export class BillingMilestonesService {
  constructor(private readonly projects: ProjectAccessService) {}

  async verify(tx: Tx, actor: Actor, raw: unknown, lineIds: string[], kind: BillingKind, complete: boolean, occurrenceId?: string) {
    const id = idText(raw);
    const milestone = await tx.projectMilestone.findFirst({ where: { id, project: await this.projects.rows(tx, actor) },
      select: { id: true, name: true, projectId: true, status: true, actualEnd: true } });
    if (!milestone) throw new NotFoundException('The Project Milestone is unavailable.');
    if (complete && milestone.status !== 'COMPLETED') throw new ConflictException('Complete the agreed milestone before billing it.');
    const [lineClaims, project] = await Promise.all([
      tx.billingAgreementLine.findMany({ where: { id: { in: lineIds } }, select: {
        lineKey: true, agreement: { select: { projectId: true, acceptanceId: true, dealId: true,
          change: { select: { order: { select: { projectId: true } } } } } },
      } }),
      tx.project.findUniqueOrThrow({ where: { id: milestone.projectId }, select: { allocations: { select: {
        lineKey: true, acceptanceId: true, dealRevenueId: true,
      } } } }),
    ]);
    for (const { lineKey, agreement } of lineClaims) {
      const matches = agreement.projectId === milestone.projectId || agreement.change?.order.projectId === milestone.projectId ||
        project.allocations.some(row => row.acceptanceId && row.acceptanceId === agreement.acceptanceId && row.lineKey === lineKey ||
          row.dealRevenueId && row.dealRevenueId === agreement.dealId);
      if (!matches) throw new ConflictException('Every milestone billing line must belong to the milestone’s Project.');
    }
    if (statutory(kind)) {
      const [documents, schedules] = await Promise.all([
        tx.billingInvoice.count({ where: {
          kind: { in: ['INVOICE', 'BILL_OF_SUPPLY'] }, status: { in: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'ISSUED'] },
          financial: { path: '$.milestone.id', equals: id },
        } }),
        tx.billingSchedule.count({ where: { status: { in: ['ACTIVE', 'PAUSED'] }, configuration: { path: '$.milestoneId', equals: id },
          occurrences: { some: { invoiceId: null, ...(occurrenceId ? { id: { not: occurrenceId } } : {}) } } } }),
      ]);
      if (documents || schedules) throw new ConflictException('This milestone has a reserved, scheduled or issued billing obligation.');
    }
    return milestone;
  }
}
