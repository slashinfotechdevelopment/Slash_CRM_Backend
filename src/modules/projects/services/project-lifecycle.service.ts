import { ConflictException, Injectable } from '@nestjs/common';
import { actorHasOverridePermission, enforceOperationalPaymentRestriction } from '../../payments/guards/payment-restrictions.guard';
import type { Project } from '../../../generated/prisma/client';
import { ProjectStatus } from '../../../generated/prisma/enums';
import { DocumentNumberingService } from '../../settings/documents/services/document-numbering.service';
import { checkVersion, choice, nullableText, object } from '../../settings/utils/settings-input.util';
import { SettingsStoreService, type Actor, type Tx } from '../../settings/services/settings-store.service';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { D } from '../../quotations/utils/quotation-calculation.util';
import { executionAudit } from '../repositories/execution-audit.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ProjectAccessService, terminalProjects } from './project-access.service';

export const projectTransitions: Record<Project['status'], readonly Project['status'][]> = {
  DRAFT: ['PLANNED', 'CANCELLED'],
  PLANNED: ['IN_PROGRESS', 'ON_HOLD', 'CANCELLED'],
  IN_PROGRESS: ['ON_HOLD', 'IN_REVIEW', 'CANCELLED'],
  ON_HOLD: ['IN_PROGRESS', 'CANCELLED'],
  IN_REVIEW: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  COMPLETED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: ['IN_PROGRESS'],
  CANCELLED: [],
};

export async function validateWeights(tx: Tx, projectId: string) {
  const weights = await tx.projectMilestone.aggregate({ where: { projectId, status: { not: 'CANCELLED' } },
    _sum: { weight: true } });
  if (!D(weights._sum.weight ?? 0).eq(100)) throw new ConflictException('Active milestone weights must total 100 percent.');
}

@Injectable()
export class ProjectLifecycleService {
  constructor(private readonly access: ProjectAccessService, private readonly txs: QuotationTransactionsService,
    private readonly numbering: DocumentNumberingService, private readonly settings: SettingsStoreService) {}

  transition(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'status', 'reason', 'paymentOverrideReason']);
    const status = choice(body.status, Object.values(ProjectStatus), 'project status');
    const reason = nullableText(body.reason, 'lifecycle reason', 500);
    return this.txs.write(async tx => {
      await this.settings.lockInstallation(tx);
      const project = await this.access.row(tx, actor, id, p.transition, true);
      const from = project.status;
      if (from === status && body.version === project.version - 1) {
        const last = await tx.auditLog.findFirst({ where: { module: 'execution', entityType: 'ProjectLifecycle',
          entityId: id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
        const values = last?.newValues;
        if (last?.actorUserId === actor.sub && values && typeof values === 'object' && !Array.isArray(values)
            && values.version === project.version && values.status === status && values.reason === (reason ?? null)) {
          return { id, status, number: project.number, version: project.version };
        }
      }
      checkVersion(body.version, project.version);
      if (!projectTransitions[from].includes(status)) throw new ConflictException('Invalid project lifecycle transition.');
      if ((['ON_HOLD', 'CANCELLED'].includes(status) || ['IN_REVIEW', 'COMPLETED', 'CLOSED'].includes(from) &&
          status === 'IN_PROGRESS') && !reason) throw new ConflictException('This transition requires a reason.');
      if (['PLANNED', 'IN_PROGRESS'].includes(status)) {
        await this.access.employee(tx, project.departmentId, project.managerId);
        if (project.progressMethod === 'MILESTONES') await validateWeights(tx, id);
        if (status === 'IN_PROGRESS' && await tx.projectDependency.count({ where: {
          projectId: id, requires: { status: { notIn: ['COMPLETED', 'CLOSED'] } },
        } })) throw new ConflictException('Required projects must finish before starting.');
      }
      if (status === 'IN_PROGRESS' && ['COMPLETED', 'CLOSED'].includes(from) && await tx.projectDependency.count({
        where: { requiresId: id, project: { status: { in: ['IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CLOSED'] } } },
      })) throw new ConflictException('An active dependent Project requires this Project to remain complete.');
      if (status === 'IN_PROGRESS') {
        const agrRec = project.agreement && typeof project.agreement === 'object' && !Array.isArray(project.agreement)
          ? project.agreement as Record<string, unknown>
          : {};
        const fallbackTotal = agrRec.total ?? agrRec.grandTotal ?? agrRec.net;
        await enforceOperationalPaymentRestriction(tx, actor, {
          scope: 'PROJECT_COMMENCEMENT',
          entityType: 'Project',
          entityId: id,
          agreementWhere: project.acceptanceId
            ? { OR: [{ projectId: id }, { acceptanceId: project.acceptanceId }] }
            : project.dealId
              ? { OR: [{ projectId: id }, { dealId: project.dealId }] }
              : { projectId: id },
          fallbackNetTotal: fallbackTotal,
          overrideReason: body.paymentOverrideReason,
          hasOverridePermission: await actorHasOverridePermission(tx, actor),
        });
      }
      if (status === 'COMPLETED') await this.ready(tx, id);
      if (terminalProjects.includes(status) && await tx.workLog.count({
        where: { projectId: id, timerState: { in: ['RUNNING', 'PAUSED'] } },
      })) throw new ConflictException('Stop the active project timers first.');
      const now = new Date();
      const number = status === 'PLANNED' ? (await this.numbering.allocate(tx, 'PROJECT', id, now)).number : project.number;
      const saved = await tx.project.update({ where: { id }, data: {
        status, number, version: { increment: 1 },
        actualStart: status === 'IN_PROGRESS' ? project.actualStart ?? now : undefined,
        actualEnd: status === 'COMPLETED' || status === 'CANCELLED' ? now :
          status === 'IN_PROGRESS' && terminalProjects.includes(from) ? null : undefined,
      }, select: { id: true, status: true, number: true, version: true } });
      await executionAudit(tx, actor, 'ProjectLifecycle', id, 'UPDATE', {
        from, status, reason: reason ?? null, version: saved.version, at: now.toISOString(),
      });
      return saved;
    });
  }

  private async ready(tx: Tx, projectId: string) {
    if (await tx.projectMilestone.count({ where: { projectId, required: true, status: { not: 'COMPLETED' } } }))
      throw new ConflictException('Complete all required milestones.');
    if (await tx.projectDeliverable.count({ where: { projectId, required: true, status: { not: 'APPROVED' } } }))
      throw new ConflictException('Approve all required deliverables.');
  }
}
