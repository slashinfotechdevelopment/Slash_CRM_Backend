import { BadRequestException, Injectable } from '@nestjs/common';
import { previewDay } from '../../settings/documents/services/document-numbering.service';
import { Prisma } from '../../../generated/prisma/client';
import { QuotationStatus } from '../../../generated/prisma/enums';
import { bad, choice, dateOnly, decimal, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { type Actor, QuotationAccessService } from './quotation-access.service';
import { QuotationApprovalPolicyService, snapshotRule } from './quotation-approval-policy.service';
import { amountLimit, D } from '../utils/quotation-calculation.util';
import { termsOf } from './quotation-draft.service';
import { editable, revisionAt, withLines } from './quotation-drafts.service';
import { day, id } from '../utils/quotation-input.util';
import { storedInput } from './quotation-items.service';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';
import { transitionPermission, transitions } from './quotation-lifecycle.service';
import { effectiveQuotationStatus } from './quotation-snapshot.service';
import { QuotationTransactionsService } from './quotation-transactions.service';

const labels = { client: { select: { code: true, displayName: true } }, deal: { select: { code: true, title: true } },
  department: { select: { code: true, name: true } }, assignedTo: { select: { userCode: true, name: true } } } satisfies Prisma.QuotationInclude;
const listInclude = { quotation: { include: labels }, approvals: {
  where: { action: 'SUBMITTED' }, take: 1, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
} } satisfies Prisma.QuotationRevisionInclude;

@Injectable()
export class QuotationReadsService {
  constructor(private readonly transactions: QuotationTransactionsService, private readonly access: QuotationAccessService,
    private readonly approvals: QuotationApprovalPolicyService) {}

  list(actor: Actor, query: unknown, pending = false, maximumPending?: number, transaction?: Tx) {
    const body = object(query, ['page', 'limit', 'search', 'status', 'clientId', 'dealId', 'departmentId', 'assignedToId',
      'from', 'to', 'minAmount', 'maxAmount', 'currency', 'approvalStatus']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const status = body.status === undefined ? undefined : choice(body.status, Object.values(QuotationStatus), 'quotation status');
    const approvalStatus = body.approvalStatus === undefined ? undefined :
      choice(body.approvalStatus, ['PENDING_APPROVAL', 'APPROVAL_REJECTED', 'APPROVED', 'NOT_SUBMITTED'], 'approval status');
    const search = body.search == null || body.search === '' ? undefined : requiredText(body.search, 'search', 120);
    const from = body.from ? dateOnly(body.from, 'from date') : undefined, to = body.to ? dateOnly(body.to, 'to date') : undefined;
    if (from && to && from > to) bad('date range');
    const minimum = body.minAmount == null ? undefined : decimal(body.minAmount, 'minimum amount', 2, amountLimit);
    const maximum = body.maxAmount == null ? undefined : decimal(body.maxAmount, 'maximum amount', 2, amountLimit);
    if (minimum && maximum && minimum.gt(maximum)) bad('amount range');
    const currency = body.currency ? requiredText(body.currency, 'currency', 3, /^[A-Z]{3}$/) : undefined;
    if ((minimum || maximum) && !currency) bad('currency for an amount range');
    const owner = Object.fromEntries(['clientId', 'dealId', 'departmentId', 'assignedToId']
      .filter(key => body[key] !== undefined).map(key => [key, id(body[key])]));
    const today = previewDay(undefined);
    const cutoff = dateOnly(today, 'current business date');
    const expired: Prisma.QuotationRevisionWhereInput = { status: 'ISSUED', validUntil: { lt: cutoff } };
    const lifecycle: Prisma.QuotationRevisionWhereInput = pending ? { status: 'PENDING_APPROVAL', validUntil: { gte: cutoff } } :
      status === 'EXPIRED' ? { OR: [{ status: 'EXPIRED' }, expired] } : status === 'ISSUED' ?
        { status, validUntil: { gte: cutoff } } : { status };
    const read = async (tx: Tx) => {
      const grant = await this.access.grant(tx, actor, p.view);
      const assignment = pending ? this.access.where(await this.access.grant(tx, actor, p.decide)) : {};
      const approvalIds = approvalStatus === undefined ? undefined : await this.approvalIds(tx, approvalStatus);
      const where: Prisma.QuotationRevisionWhereInput = {
        current: true, AND: [lifecycle], id: approvalIds === undefined ? undefined : { in: approvalIds },
        quotation: { AND: [this.access.where(grant), assignment, owner] },
        quotationDate: { gte: from, lte: to }, grandTotal: { gte: minimum, lte: maximum }, currency,
        ...(search ? { OR: [{ subject: { contains: search } }, { quotation: { OR: [
          { number: { contains: search } }, { draftReference: { contains: search } }, { client: { displayName: { contains: search } } },
        ] } }] } : {}),
      };
      const orderBy = [{ quotationDate: 'desc' }, { id: 'asc' }] satisfies Prisma.QuotationRevisionOrderByWithRelationInput[];
      if (pending) {
        const candidates = await tx.quotationRevision.findMany({ where, orderBy, take: maximumPending === undefined ? undefined : maximumPending + 1, include: { ...listInclude, ...withLines } });
        if (maximumPending !== undefined && candidates.length > maximumPending) throw new BadRequestException('Too many quotations await eligibility review.');
        const related = await Promise.all(candidates.map(async row => {
          const [submission] = row.approvals;
          if (!submission) return null;
          const coverage = await this.approvals.coverage(tx, row.quotation, row, row.items, termsOf(row).overallDiscount);
          if (!coverage.rule || coverage.coverageKey !== submission.coverageKey) return null;
          const eligible = await this.approvals.eligible(tx, row.quotation, coverage.rule, [row.quotation.createdById, row.preparedById, submission.actorId]);
          return eligible.includes(actor.sub) ? this.summary(row, today) : null;
        }));
        const rows = related.filter((row): row is NonNullable<typeof row> => row !== null);
        const summary: Record<string, { count: number; total: string }> = {};
        for (const row of rows) {
          const entry = summary[row.currency] ?? { count: 0, total: '0' };
          summary[row.currency] = { count: entry.count + 1, total: D(entry.total).plus(row.grandTotal).toFixed(2) };
        }
        return { items: rows.slice(skip, skip + size), total: rows.length, page, limit: size, summary };
      }
      const [rows, total, amounts, states, overdue] = await Promise.all([
        tx.quotationRevision.findMany({ where, orderBy, include: listInclude, skip, take: size }),
        tx.quotationRevision.count({ where }),
        tx.quotationRevision.groupBy({ by: ['currency'], where, _count: { _all: true }, _sum: { grandTotal: true } }),
        tx.quotationRevision.groupBy({ by: ['status'], where, _count: { _all: true } }),
        tx.quotationRevision.count({ where: { AND: [where, expired] } }),
      ]);
      const statusCounts: Partial<Record<QuotationStatus, number>> = Object.fromEntries(states.map(row => [row.status, row._count._all]));
      if (overdue) {
        const outstanding = (statusCounts.ISSUED ?? 0) - overdue;
        if (outstanding) statusCounts.ISSUED = outstanding;
        else delete statusCounts.ISSUED;
        statusCounts.EXPIRED = (statusCounts.EXPIRED ?? 0) + overdue;
      }
      return { items: rows.map(row => this.summary(row, today)), total, page, limit: size,
        summary: Object.fromEntries(amounts.map(row => [row.currency, { count: row._count._all, total: row._sum.grandTotal?.toFixed(2) ?? '0.00' }])),
        statusCounts };
    };
    return transaction ? read(transaction) : this.transactions.db.$transaction(read, { isolationLevel: 'RepeatableRead', timeout: 20000 });
  }

  detail(actor: Actor, identifier: string, revision?: number) {
    return this.transactions.db.$transaction(async tx => {
      const quote = await this.access.row(tx, actor, id(identifier));
      const row = await revisionAt(tx, quote.id, revision);
      const today = previewDay(undefined);
      const status = effectiveQuotationStatus(row, today);
      const withinValidity = day(row.validUntil) >= today && day(row.quotationDate) <= today;
      const canHistory = await this.access.allowed(tx, actor, p.history, quote);
      if (!row.current && !canHistory) await this.access.require(tx, actor, p.history, quote);
      const owner = await tx.quotation.findUniqueOrThrow({ where: { id: quote.id }, include: labels });
      const actions = Object.fromEntries(await Promise.all([
        ...transitions.map(async action => [action, await this.access.allowed(tx, actor, transitionPermission[action], quote)] as const),
        ...([['edit', p.edit], ['costView', p.costView], ['costEdit', p.costEdit], ['profit', p.profit],
          ['discount', p.discount], ['rate', p.rate], ['terms', p.terms]] as const)
          .map(async ([key, permission]) => [key, await this.access.allowed(tx, actor, permission, quote)] as const),
      ]));
      const [history, approvalHistory, activity, issuedRevision, approval] = await Promise.all([
        canHistory ? tx.quotationRevision.findMany({ where: { quotationId: quote.id }, orderBy: { revision: 'desc' },
          select: { revision: true, status: true, version: true, issuedAt: true, current: true, grandTotal: true, currency: true, validUntil: true } }) : [],
        canHistory || actions.approve ? tx.quotationApproval.findMany({ where: { revisionId: row.id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: {
            action: true, actor: { select: { userCode: true, name: true } }, createdAt: true, snapshot: true, reason: true,
          } }) : [],
        canHistory ? tx.quotationActivity.findMany({ where: { revisionId: row.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 100, select: { action: true, actor: { select: { userCode: true, name: true } }, reason: true,
            createdAt: true, previousStatus: true, nextStatus: true } }) : [],
        tx.quotationRevision.findFirst({ where: { quotationId: quote.id, status: 'ISSUED', validUntil: { gte: dateOnly(today, 'current business date') } }, select: { revision: true, validUntil: true } }),
        row.issuedAt ? null : this.approvals.coverage(tx, quote, row, row.items, termsOf(row).overallDiscount),
      ]);
      const [acceptance, customerResponse, delivery] = await Promise.all([
        tx.quotationAcceptance.findUnique({ where: { quotationId: quote.id }, select: { revisionId: true } }),
        tx.customerResponse.findFirst({ where: { revisionId: row.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { action: true } }),
        tx.commercialCommunication.findFirst({ where: { document: { quotationRevisionId: row.id }, state: 'SMTP_ACCEPTED' },
          select: { id: true } }),
      ]);
      const customerState = acceptance?.revisionId === row.id ? 'ACCEPTED' :
        status === 'ISSUED' ? customerResponse?.action ?? (delivery ? 'SENT' : 'ISSUED') : status;
      const submission = await tx.quotationApproval.findFirst({ where: { revisionId: row.id, action: 'SUBMITTED' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
      const excluded = [quote.createdById, row.preparedById, ...(submission ? [submission.actorId] : [])];
      const eligible = approval?.rule && (actions.approve || actions.submit || actions.issue) ?
        await this.approvals.eligible(tx, quote, approval.rule, excluded) : [];
      const currentDraft = !acceptance && row.current && !row.issuedAt && editable.some(status => status === row.status);
      const decisions = withinValidity && row.current && row.status === 'PENDING_APPROVAL' && eligible.includes(actor.sub) && submission?.coverageKey === approval?.coverageKey;
      return { quotation: owner, customerState, revision: { ...row, status, quotationDate: day(row.quotationDate), validUntil: day(row.validUntil),
        grandTotal: row.grandTotal.toFixed(2), items: row.items.map(item => ({ ...storedInput(item), tax: item.taxSnapshot, catalog: item.sourceSnapshot })) },
        history: history.map(entry => ({ ...entry, status: effectiveQuotationStatus(entry, today) })),
        approvalHistory, activity, issuedRevision, approval: approval?.rule ? { rule: snapshotRule(approval.rule),
          eligibleApproverExists: eligible.length > 0, amountBasis: 'SELECTED_TOTAL_INCLUDING_OUTPUT_TAX' } : null,
        actions: { ...actions, approve: actions.approve && decisions, reject: actions.reject && decisions,
          edit: actions.edit && currentDraft, submit: actions.submit && currentDraft && withinValidity,
          issue: actions.issue && currentDraft && withinValidity && (approval?.rule ? row.status === 'APPROVED' : row.status === 'DRAFT' || row.status === 'APPROVED'),
          revise: actions.revise && !acceptance && row.current && Boolean(quote.number) && !currentDraft,
          cancel: actions.cancel && !acceptance && (row.current || canHistory) && (currentDraft || status === 'ISSUED'),
          expire: actions.expire && !acceptance && row.status === 'ISSUED' && day(row.validUntil) < previewDay(undefined) } };
    }, { isolationLevel: 'RepeatableRead', timeout: 20000 });
  }

  private async approvalIds(tx: Tx, state: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT r.id FROM quotation_revisions r
      WHERE r.current = TRUE AND (CASE WHEN r.status = 'DRAFT' THEN 'NOT_SUBMITTED' ELSE COALESCE((
        SELECT CASE WHEN a.action = 'SUBMITTED' THEN 'PENDING_APPROVAL'
          WHEN a.action = 'REJECTED' THEN 'APPROVAL_REJECTED' ELSE a.action END
        FROM quotation_approvals a WHERE a.revision_id = r.id AND a.commercial_version = r.commercial_version
        ORDER BY a.created_at DESC, a.id DESC LIMIT 1
      ), 'NOT_SUBMITTED') END) = ${state}`;
    return rows.map(row => row.id);
  }

  private summary(row: Prisma.QuotationRevisionGetPayload<{ include: typeof listInclude }>, today: string) {
    return { id: row.quotationId, draftReference: row.quotation.draftReference, number: row.quotation.number,
      revision: row.revision, version: row.version, status: effectiveQuotationStatus(row, today), subject: row.subject,
      date: day(row.quotationDate), validUntil: day(row.validUntil), currency: row.currency,
      grandTotal: row.grandTotal.toFixed(2), client: row.quotation.client, deal: row.quotation.deal,
      department: row.quotation.department, assignedTo: row.quotation.assignedTo,
      matchedRule: (row.approvals[0]?.snapshot as { rule?: { name: string } } | undefined)?.rule?.name ?? null };
  }
}
