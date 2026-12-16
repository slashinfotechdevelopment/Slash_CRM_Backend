import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { executionPermissions } from '../../projects/constants/execution-permissions.constants';
import { lockEmployee, WorkContextService } from '../../projects/services/work-context.service';
import { D, fixed, rounded } from '../../quotations/utils/quotation-calculation.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { bad, choice, idText, integer, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { BillingAccessService, billingAudit, billingLock, p } from './billing-access.service';
import { activeBilling, BillingDraftsService, readDraft } from './billing-drafts.service';
import { billingKey, digest, json, money } from '../utils/billing-values.util';

@Injectable()
export class BillingWorkService {
  constructor(private readonly txs: QuotationTransactionsService, private readonly access: BillingAccessService,
    private readonly drafts: BillingDraftsService, private readonly work: WorkContextService) {}

  classify(actor: Actor, id: string, input: unknown) {
    idText(id);
    const body = object(input, ['classification', 'lineId', 'seconds', 'description']);
    const classification = choice(body.classification, ['NON_BILLABLE', 'BILLABLE'], 'customer billing classification');
    return this.txs.write(async tx => {
      const prior = await this.work.row(tx, actor, id, executionPermissions.workView);
      await lockEmployee(tx, prior.employeeId);
      await billingLock(tx);
      const row = await this.work.row(tx, actor, id, executionPermissions.workView);
      if (row.employeeId === actor.sub) throw new ForbiddenException('Customer billing requires independent Work Log approval.');
      await this.access.owner(tx, actor, p.work);
      if (row.status !== 'APPROVED' || await tx.workLog.findUnique({ where: { correctionOfId: id } }))
        throw new ConflictException('Use an effective approved Work Log with no outstanding correction.');
      if (await tx.billingWorkApproval.findUnique({ where: { workLogId: id } }))
        throw new ConflictException('Customer billing classification already exists.');
      const description = requiredText(body.description, 'customer billing description', 1200);
      const intervalEvidence = row.intervals.map(interval => ({ id: interval.id,
        from: interval.startedAt.toISOString(), to: interval.endedAt?.toISOString() ?? null }));
      let lineId: string | null = null, rate = '0.00', gross = '0.00', seconds = 0;
      if (classification === 'BILLABLE') {
        lineId = idText(body.lineId);
        const line = await tx.billingAgreementLine.findUnique({ where: { id: lineId } });
        if (!line) throw new NotFoundException('Hourly agreement line is unavailable.');
        const agreement = await this.access.agreement(tx, actor, line.agreementId, p.work);
        if (!row.projectId || !await tx.projectAllocation.findFirst({ where: { projectId: row.projectId,
          ...(agreement.acceptanceId ? { acceptanceId: agreement.acceptanceId, lineKey: line.lineKey } :
            agreement.dealId ? { dealRevenueId: agreement.dealId } : { projectId: agreement.projectId ?? '', lineKey: line.lineKey }) },
          select: { id: true } }))
          throw new ConflictException('This Work Log has no matching commercial Project allocation.');
        const commercial = record(line.snapshot);
        if (commercial.pricing !== 'HOURLY') bad('accepted hourly selling rate');
        rate = string(commercial.rate);
        const agreedHours = D(string(commercial.quantity) || '0');
        if (D(rate).lte(0) || agreedHours.lte(0)) bad('positive accepted hourly selling rate and quantity');
        seconds = integer(body.seconds, 'approved work seconds', 1, row.recordedSeconds);
        gross = fixed(D(line.total).mul(seconds).div(agreedHours.mul(3600)));
      } else if (body.lineId || body.seconds) bad('non-billable classification details');
      const snapshot = json({ rate, gross, description, workDate: row.workDate.toISOString().slice(0, 10), evidence: intervalEvidence,
        workVersion: row.version, unit: 'hour' });
      const saved = await tx.billingWorkApproval.create({ data: { workLogId: id, lineId, actorId: actor.sub, classification, seconds, snapshot } });
      await billingAudit(tx, actor, 'BillingWorkApproval', saved.id, 'CLASSIFY', { workLogId: id, classification, seconds });
      return { id: saved.id, workLogId: id, classification, seconds, sellingRate: rate };
    });
  }

  draft(actor: Actor, input: unknown) {
    const body = object(input, ['key', 'clientId', 'addressId', 'place', 'dueOn', 'uses']);
    const key = billingKey(body.key), clientId = idText(body.clientId);
    if (!Array.isArray(body.uses) || !body.uses.length || body.uses.length > 100) bad('hourly invoice allocations');
    const uses = body.uses.map(input => {
      const row = object(input, ['approvalId', 'seconds']);
      return { approvalId: idText(row.approvalId), seconds: integer(row.seconds, 'billing seconds', 1, 2147483647) };
    }).sort((a, b) => a.approvalId.localeCompare(b.approvalId));
    const ids = uses.map(use => use.approvalId);
    if (new Set(ids).size !== ids.length) bad('duplicate work approval');
    const requestHash = digest({ ...body, uses });
    return this.txs.write(async tx => {
      const approvals = await tx.billingWorkApproval.findMany({ where: { id: { in: ids } },
        include: { log: { select: { employeeId: true } } } });
      if (approvals.length !== ids.length) throw new NotFoundException('Work approval is unavailable.');
      for (const employee of [...new Set(approvals.map(row => row.log.employeeId))].sort()) await lockEmployee(tx, employee);
      await billingLock(tx);
      await this.access.destination(tx, actor, clientId, p.create);
      const operationKey = digest({ actor: actor.sub, clientId, key });
      const existing = await tx.billingInvoice.findUnique({ where: { operationKey } });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException('The hourly billing key was used with different quantities.');
        return this.access.invoice(tx, actor, existing.id);
      }
      const totals = new Map<string, ReturnType<typeof D>>();
      const lines = [];
      for (const input of uses) {
        const approval = approvals.find(row => row.id === input.approvalId)!;
        const log = await this.work.row(tx, actor, approval.workLogId, executionPermissions.workView);
        if (approval.classification !== 'BILLABLE' || !approval.lineId || log.status !== 'APPROVED' ||
          await tx.workLog.findUnique({ where: { correctionOfId: log.id } }))
          throw new ConflictException('This Work Log is unavailable for billing.');
        const existingUsage = await tx.billingWorkUse.findMany({ where: { approvalId: approval.id,
          invoice: { status: { in: [...activeBilling] } } }, select: { seconds: true, snapshot: true } });
        const remainingSeconds = approval.seconds - existingUsage.reduce((sum, row) => sum + row.seconds, 0);
        if (input.seconds > remainingSeconds) throw new ConflictException('Approved work quantity is already reserved or billed.');
        const remainingGross = existingUsage.reduce((sum, row) => sum.minus(money(record(row.snapshot).amount)),
          money(record(approval.snapshot).gross));
        const amount = rounded(remainingGross.mul(input.seconds).div(remainingSeconds));
        if (amount.lte(0)) bad('hourly allocation of at least one paisa');
        totals.set(approval.lineId, D(totals.get(approval.lineId) ?? 0).plus(amount));
        lines.push({ ...input, snapshot: json({ ...record(approval.snapshot), amount: fixed(amount) }) });
      }
      const draft = readDraft({ currency: 'INR', method: 'FULL', kind: 'INVOICE', key, clientId,
        addressId: body.addressId, place: body.place, dueOn: body.dueOn,
        allocations: [...totals].map(([lineId, total]) => ({ lineId, total: fixed(total) })) });
      const invoice = await this.drafts.save(tx, actor, { ...draft, method: 'HOURLY' }, { requestHash });
      await tx.billingWorkUse.createMany({ data: lines.map(line => ({ ...line, invoiceId: invoice.id })) });
      await billingAudit(tx, actor, 'BillingInvoice', invoice.id, 'HOURLY_ALLOCATIONS', { approvedLogs: lines.length });
      return invoice;
    });
  }

  list(actor: Actor, query: unknown) {
    const body = object(query, ['workLogId']);
    const workLogId = body.workLogId ? idText(body.workLogId) : undefined;
    return this.txs.db.$transaction(async tx => {
      await this.access.owner(tx, actor, p.work);
      const where = await this.work.where(tx, actor);
      const scope = await this.access.agreementFilter(tx, actor, p.view);
      const rows = await tx.billingWorkApproval.findMany({ where: { workLogId, log: where,
        OR: [{ line: { agreement: scope } }, { classification: 'NON_BILLABLE', actorId: actor.sub }] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100,
        include: { allocations: { where: { invoice: { status: { in: [...activeBilling] } } }, select: { seconds: true } } } });
      return rows.map(({ id, workLogId, seconds, lineId, classification, snapshot, allocations }) => ({
        id, workLogId, lineId, classification, seconds, workDate: record(snapshot).workDate, sellingRate: record(snapshot).rate,
        reservedOrIssuedSeconds: allocations.reduce((sum, row) => sum + row.seconds, 0),
      }));
    });
  }
}
