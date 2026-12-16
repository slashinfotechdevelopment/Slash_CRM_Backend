import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PaymentKind, PaymentStatus } from '../../../generated/prisma/enums';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { effectiveTax } from '../../settings/repositories/commercial-tax-context.repository';
import { choice, idText, nullableText, object, pageNumbers } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { istDateValue } from '../guards/financial-periods.guard';
import { paymentApprovalRestartRequired } from '../repositories/payment-approval-round.repository';
import { PaymentAccessService } from './payment-access.service';
import { hasChequeHold } from '../repositories/payment-cheque-hold.repository';
import { PaymentAllocationsService } from './payment-allocations.service';
import { invoiceAdvanceGst } from '../repositories/payment-invoice-gst.repository';
import { pp } from '../repositories/payment-audit.repository';
import { D, fixed } from '../utils/payment-values.util';

@Injectable()
export class PaymentReadsService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
    private readonly allocations: PaymentAllocationsService,
  ) {}

  list(actor: Actor, input: unknown) {
    const body = object(input ?? {}, ['status', 'kind', 'methodKind', 'clientId', 'bankAccountId', 'from', 'to', 'search', 'page', 'limit']);
    const { page, size, skip } = pageNumbers(body.page, body.limit);
    const status = body.status ? choice(body.status, Object.values(PaymentStatus), 'payment status') : undefined;
    const kind = body.kind ? choice(body.kind, Object.values(PaymentKind), 'payment kind') : undefined;
    const methodKind = body.methodKind ? String(body.methodKind).trim().toUpperCase().slice(0, 16) : undefined;
    const clientId = body.clientId ? idText(body.clientId) : undefined;
    const bankAccountId = body.bankAccountId ? idText(body.bankAccountId) : undefined;
    const from = body.from ? istDateValue(String(body.from)) : undefined;
    const to = body.to ? istDateValue(String(body.to)) : undefined;
    const search = nullableText(body.search, 'search query', 120);

    return this.txs.db.$transaction(async tx => {
      const scope = await this.access.paymentFilter(tx, actor, pp.view);
      const where: Prisma.PaymentRecordWhereInput = {
        AND: [
          scope,
          { status, kind, methodKind, clientId, bankAccountId },
          from || to ? { effectiveDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {},
          search ? { OR: [{ referenceNormalized: { contains: search.toUpperCase() } }, { notes: { contains: search } }, { client: { displayName: { contains: search } } }] } : {},
        ],
      };
      const [items, total] = await Promise.all([
        tx.paymentRecord.findMany({
          where,
          include: {
            client: { select: { id: true, displayName: true } },
            paymentMethod: { select: { id: true, code: true, name: true } },
            bankAccount: { select: { id: true, bank: true, branch: true, accountLastFour: true } },
            receipts: { select: { id: true, kind: true, number: true, pdf: { select: { state: true } } } },
            reversals: { select: { kind: true, status: true } },
          },
          orderBy: [{ effectiveDate: 'desc' }, { recordedAt: 'desc' }],
          skip,
          take: size,
        }),
        tx.paymentRecord.count({ where }),
      ]);
      return { total, page, limit: size, items: items.map(({ reversals, ...row }) => ({
        ...row, hasPendingChequeReversal: hasChequeHold({ ...row, reversals }),
      })) };
    });
  }

  detail(actor: Actor, id: string) {
    return this.txs.db.$transaction(async tx => {
      const payment = await this.access.payment(tx, actor, idText(id), pp.view);
      return { ...payment, approvalRestartRequired: await paymentApprovalRestartRequired(tx, payment) };
    });
  }

  lookups(actor: Actor, clientId?: string) {
    return this.txs.db.$transaction(async tx => {
      await this.access.requireGlobal(tx, actor, pp.view);
      const clientScope = await this.access.clientScope(tx, actor);
      const invScope = await this.access.invoiceLookupWhere(tx, actor);
      const agrScope = await this.access.agreementLookupWhere(tx, actor);
      const cid = clientId ? idText(clientId) : undefined;
      if (cid && !(await tx.client.count({ where: { id: cid, ...clientScope } }))) {
        throw new NotFoundException('Client is outside your authorization scope.');
      }
      const [clients, methods, bankAccounts, taxCodes, invoices, agreements] = await Promise.all([
        tx.client.findMany({ where: { AND: [clientScope, { status: 'ACTIVE', deletedAt: null }] }, select: { id: true, displayName: true, gstin: true }, orderBy: { displayName: 'asc' }, take: 200 }),
        tx.paymentMethod.findMany({ where: { status: 'ACTIVE' }, select: { id: true, code: true, name: true }, orderBy: { name: 'asc' } }),
        tx.organizationBankAccount.findMany({ where: { status: 'ACTIVE' }, select: { id: true, bank: true, branch: true, accountLastFour: true, ifsc: true }, orderBy: { bank: 'asc' } }),
        tx.organizationTaxCode.findMany({
          include: { versions: { where: effectiveTax(new Date()), take: 1, select: { id: true, cgst: true, sgst: true, igst: true } } },
          orderBy: { name: 'asc' },
        }),
        cid
          ? tx.billingInvoice.findMany({
              where: { AND: [invScope, { clientId: cid, status: 'ISSUED', kind: { in: ['INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE', 'ADVANCE_REQUEST'] } }] },
              select: { id: true, number: true, kind: true, issuedAt: true, financial: true },
              orderBy: [{ issuedAt: 'asc' }],
              take: 100,
            })
          : Promise.resolve([]),
        cid
          ? tx.billingAgreement.findMany({
              where: { AND: [agrScope, { clientId: cid }] },
              select: { id: true, source: true, originKey: true, snapshot: true, lines: { take: 1, select: { snapshot: true } } },
              orderBy: { createdAt: 'desc' },
              take: 50,
            })
          : Promise.resolve([]),
      ]);
      const balances = cid ? await this.allocations.balancesMap(tx, invoices.map(i => i.id)) : new Map();
      return {
        clients,
        methods,
        bankAccounts,
        taxCodes: taxCodes.map(tc => ({
          id: tc.id,
          code: tc.code,
          name: tc.name,
          classification: tc.classification,
          rate: fixed(D(tc.versions[0]?.igst ?? '0')),
        })),
        agreements: agreements.map(a => ({
          id: a.id,
          sourceKind: a.source,
          title: string(record(a.snapshot).title) || string(record(a.lines[0]?.snapshot).description) || `${a.source} (${a.originKey})`,
        })),
        invoices: invoices.map(i => ({ ...i, dueOn: string(record(i.financial).dueOn), balance: balances.get(i.id) ?? null })),
      };
    });
  }

  invoicePayments(actor: Actor, rawInvoiceId: string) {
    const invoiceId = idText(rawInvoiceId);
    return this.txs.db.$transaction(async tx => {
      const inv = await this.access.invoiceInScope(tx, actor, invoiceId, pp.view);
      const balances = await this.allocations.balancesMap(tx, [invoiceId]);
      const paymentScope = await this.access.paymentFilter(tx, actor, pp.view);
      const [events, advanceGst] = await Promise.all([
        tx.paymentAllocation.findMany({
          where: { invoiceId, payment: paymentScope },
          select: { id: true, eventType: true, amount: true, effectiveDate: true,
            payment: { select: { id: true, methodKind: true } } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        }),
        invoiceAdvanceGst(tx, invoiceId),
      ]);
      const advanceTax = advanceGst.total;
      const invoiceTax = D(string(record(inv.financial).tax) || '0');
      return {
        invoice: { id: inv.id, number: inv.number, kind: inv.kind, status: inv.status },
        summary: balances.get(invoiceId)!,
        gst: { invoiceTax: fixed(invoiceTax), advanceTaxAdjusted: fixed(advanceTax),
          remainingInvoiceTax: fixed(invoiceTax.minus(advanceTax)) },
        events,
      };
    });
  }

  related(actor: Actor, kind: string, rawEntityId: string) {
    const entityId = idText(rawEntityId);
    return this.txs.db.$transaction(async tx => {
      const scope = await this.access.paymentFilter(tx, actor, pp.view);
      let agrWhere: Prisma.BillingAgreementWhereInput | null = null;
      let directClientWhere: Prisma.PaymentRecordWhereInput | null = null;
      if (kind === 'client') directClientWhere = { clientId: entityId };
      else if (kind === 'deal') agrWhere = { dealId: entityId };
      else if (kind === 'project') agrWhere = { projectId: entityId };
      else if (kind === 'enrollment') agrWhere = { enrollmentId: entityId };
      else if (kind === 'quotation') agrWhere = { acceptance: { revision: { quotationId: entityId } } };
      else throw new NotFoundException('Unsupported entity relationship kind.');

      let paymentWhere: Prisma.PaymentRecordWhereInput;
      if (directClientWhere) {
        paymentWhere = { AND: [scope, directClientWhere] };
      } else {
        const visibleAgr = await this.access.agreementWhere(tx, actor, pp.view);
        const agrs = await tx.billingAgreement.findMany({ where: { AND: [visibleAgr, agrWhere!] }, select: { id: true } });
        const agrIds = agrs.map(a => a.id);
        const claimInvIds = agrIds.length
          ? (await tx.billingClaim.findMany({ where: { line: { agreementId: { in: agrIds } } }, select: { invoiceId: true }, distinct: ['invoiceId'] })).map(c => c.invoiceId)
          : [];
        paymentWhere = agrIds.length
          ? { AND: [scope, { OR: [{ agreementId: { in: agrIds } }, { allocations: { some: { invoiceId: { in: claimInvIds } } } }] }] }
          : { id: '__none__' };
      }

      const items = await tx.paymentRecord.findMany({
        where: paymentWhere,
        select: {
          id: true, kind: true, status: true, amount: true, allocatedAmount: true, unallocatedAmount: true, refundedAmount: true, reversedAmount: true,
          effectiveDate: true, methodKind: true, payerDetails: true,
          reversals: { select: { kind: true, status: true } },
          receipts: { select: { id: true, number: true, kind: true } },
        },
        orderBy: { effectiveDate: 'desc' },
        take: 100,
      });

      const confirmed = items.filter(p => p.status === 'CONFIRMED');
      const totalConfirmed = confirmed.reduce((s, p) => s.plus(p.amount), D());
      const held = confirmed.filter(hasChequeHold);
      const unallocatedCredit = confirmed.filter(row => !hasChequeHold(row)).reduce((s, p) => s.plus(p.unallocatedAmount), D());
      const pendingChequeReversalExposure = held.reduce((s, p) => s.plus(p.amount).minus(p.refundedAmount), D());
      const refunded = items.reduce((s, p) => s.plus(p.refundedAmount), D());
      const reversed = items.reduce((s, p) => s.plus(p.reversedAmount), D());
      return {
        summary: {
          count: items.length,
          confirmedTotal: fixed(totalConfirmed),
          unallocatedCredit: fixed(unallocatedCredit),
          pendingChequeReversalExposure: fixed(pendingChequeReversalExposure),
          refundedTotal: fixed(refunded),
          reversedTotal: fixed(reversed),
        },
        items: items.map(({ reversals, ...row }) => ({ ...row, hasPendingChequeReversal: hasChequeHold({ ...row, reversals }) })),
      };
    });
  }

  listRefunds(actor: Actor) {
    return this.txs.db.$transaction(async tx => {
      const filter = await this.access.paymentFilter(tx, actor, pp.view);
      return tx.paymentRefund.findMany({
        where: { payment: filter },
        include: {
          client: { select: { id: true, displayName: true } },
          payment: { select: { id: true, kind: true, methodKind: true, amount: true } },
          vouchers: { select: { id: true, number: true, kind: true, pdf: { select: { state: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    });
  }

  listReversalsAndDisputes(actor: Actor) {
    return this.txs.db.$transaction(async tx => {
      const filter = await this.access.paymentFilter(tx, actor, pp.view);
      const [reversals, disputes] = await Promise.all([
        tx.paymentReversal.findMany({
          where: { payment: filter },
          include: { payment: { select: { id: true, amount: true, methodKind: true, client: { select: { id: true, displayName: true } } } } },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        tx.paymentDispute.findMany({
          where: { payment: filter },
          include: { client: { select: { id: true, displayName: true } } },
          orderBy: { openedAt: 'desc' },
          take: 100,
        }),
      ]);
      return { reversals, disputes };
    });
  }
}
