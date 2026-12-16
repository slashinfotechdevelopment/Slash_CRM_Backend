import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { dateOnly, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { executionAudit } from '../repositories/execution-audit.repository';
import { executionPermissions as p } from '../constants/execution-permissions.constants';
import { ensureOpen, ProjectAccessService } from './project-access.service';
import { dateOrder, hours, optionalDay } from '../utils/project-input.util';
import { businessWorkDay } from '../repositories/work-intervals.repository';

@Injectable()
export class ProjectTeamService {
  constructor(private readonly access: ProjectAccessService, private readonly txs: QuotationTransactionsService) {}

  add(actor: Actor, projectId: string, input: unknown) {
    return this.txs.write(tx => this.addIn(tx, actor, projectId, input));
  }

  async addIn(tx: Tx, actor: Actor, projectId: string, input: unknown) {
    const body = object(input, ['employeeId', 'role', 'startOn', 'endOn', 'estimatedHours']);
    const employeeId = idText(body.employeeId), startOn = dateOnly(body.startOn, 'assignment start');
    const endOn = optionalDay(body.endOn, 'assignment end'), role = requiredText(body.role, 'project role', 80);
    dateOrder(startOn, endOn);
    const project = await this.access.row(tx, actor, projectId, p.team, true);
      ensureOpen(project);
      await this.access.employee(tx, project.departmentId, employeeId);
      const overlapping = await tx.projectMember.findFirst({ where: { employeeId, projectId,
        OR: [{ endOn: null }, { endOn: { gte: startOn } }],
        startOn: endOn ? { lte: endOn } : undefined,
      } });
      if (overlapping) throw new ConflictException('This employee has an overlapping assignment.');
      const today = businessWorkDay(new Date());
      await tx.projectMember.updateMany({ where: { employeeId, projectId, activeSlot: 1, endOn: { lt: today } },
        data: { activeSlot: null, endedAt: new Date() } });
      const row = await tx.projectMember.create({ data: { projectId, employeeId, departmentId: project.departmentId,
        role, startOn, endOn, estimatedHours: hours(body.estimatedHours), activeSlot: endOn && endOn < today ? null : 1 } });
      await executionAudit(tx, actor, 'ProjectMember', projectId, 'CREATE', { id: row.id, employeeId, role });
      return row;
  }

  end(actor: Actor, projectId: string, memberId: string, input: unknown) {
    const body = object(input, ['endOn', 'reason']);
    const endOn = dateOnly(body.endOn, 'assignment end'), reason = requiredText(body.reason, 'assignment reason', 500);
    const today = businessWorkDay(new Date());
    if (endOn > today) throw new ConflictException('Use an end date on or before today to end this assignment.');
    return this.txs.write(async tx => {
      await this.access.row(tx, actor, projectId, p.team, true);
      const row = await tx.projectMember.findFirst({ where: { id: memberId, projectId, activeSlot: 1 } });
      if (!row) throw new NotFoundException('Active project membership not found.');
      dateOrder(row.startOn, endOn);
      const saved = await tx.projectMember.update({ where: { id: memberId },
        data: { endOn, endedAt: new Date(), activeSlot: null } });
      await executionAudit(tx, actor, 'ProjectMember', projectId, 'UPDATE', { id: row.id, employeeId: row.employeeId, reason });
      return saved;
    });
  }
}
