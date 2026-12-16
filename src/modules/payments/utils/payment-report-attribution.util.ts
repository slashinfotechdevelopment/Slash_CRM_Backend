import type { Prisma } from '../../../generated/prisma/client';
import { AllocationEventType } from '../../../generated/prisma/enums';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import type { Tx } from '../../settings/services/settings-store.service';
import { istDateStr } from '../guards/financial-periods.guard';
import { apportion, D } from './payment-values.util';

const agreementSources: Readonly<Record<string, string>> = {
  QUOTATION: 'Quotation agreement', DEAL: 'Deal agreement', PROJECT: 'Project agreement',
  ENROLLMENT: 'Training agreement', CHANGE_ORDER: 'Change order agreement', DIRECT: 'Direct agreement',
};

export type AttributionTarget = {
  agreementId: string | null;
  agreementLabel: string | null;
  dealId: string | null;
  dealLabel: string | null;
  projectId: string | null;
  projectLabel: string | null;
  courseId: string | null;
  courseLabel: string | null;
  internshipId: string | null;
  internshipLabel: string | null;
};

export type CollectionSlice = AttributionTarget & {
  paymentId: string;
  gross: ReturnType<typeof D>;
  taxableValue: ReturnType<typeof D>;
  tax: ReturnType<typeof D>;
  isUnallocated: boolean;
};

export type ReportFilters = {
  clientId?: string;
  dealId?: string;
  agreementId?: string;
  projectId?: string;
  courseId?: string;
  internshipId?: string;
  methodKind?: string;
  bankAccountId?: string;
};

const emptyTarget = (): AttributionTarget => ({
  agreementId: null, agreementLabel: null, dealId: null, dealLabel: null,
  projectId: null, projectLabel: null, courseId: null, courseLabel: null,
  internshipId: null, internshipLabel: null,
});

export async function buildPaymentSlices(
  tx: Tx,
  payments: { id: string; amount: unknown; agreementId: string | null; gstAdvanceSnapshot: unknown }[],
  toStr: string | undefined,
  scope: { invoices: Prisma.BillingInvoiceWhereInput; agreements: Prisma.BillingAgreementWhereInput },
): Promise<CollectionSlice[]> {
  if (!payments.length) return [];
  const payIds = payments.map(p => p.id);
  const toVal = toStr ? new Date(toStr + 'T00:00:00.000Z') : undefined;

  const allocs = await tx.paymentAllocation.findMany({
    where: { paymentId: { in: payIds }, ...(toVal ? { effectiveDate: { lte: toVal } } : {}) },
    select: { paymentId: true, invoiceId: true, eventType: true, amount: true },
  });

  const payInvNet = new Map<string, Map<string, ReturnType<typeof D>>>();
  const invIds = new Set<string>();
  for (const a of allocs) {
    const m = payInvNet.get(a.paymentId) ?? new Map<string, ReturnType<typeof D>>();
    const cur = m.get(a.invoiceId) ?? D();
    const pos = a.eventType === AllocationEventType.ALLOCATE || a.eventType === AllocationEventType.ADVANCE_APPLY;
    m.set(a.invoiceId, pos ? cur.plus(a.amount) : cur.minus(a.amount));
    payInvNet.set(a.paymentId, m);
    invIds.add(a.invoiceId);
  }

  const invoices = invIds.size
    ? await tx.billingInvoice.findMany({
        where: { id: { in: [...invIds] } },
        select: {
          id: true,
          claims: {
            select: {
              total: true,
              line: {
                select: {
                  id: true,
                  lineKey: true,
                  agreementId: true,
                  agreement: {
                    select: {
                      id: true, source: true, createdAt: true, dealId: true, projectId: true, enrollmentId: true, acceptanceId: true, snapshot: true,
                      deal: { select: { id: true, title: true } },
                      project: { select: { id: true, name: true, dealId: true, deal: { select: { id: true, title: true } } } },
                      acceptance: { select: { id: true, quotation: { select: { dealId: true, deal: { select: { id: true, title: true } } } } } },
                      change: { select: { order: { select: { project: { select: { id: true, name: true, dealId: true, deal: { select: { id: true, title: true } } } } } } } },
                      enrollment: { select: { id: true, dealId: true, deal: { select: { id: true, title: true } }, placements: { orderBy: [{ startsOn: 'asc' }, { id: 'asc' }], take: 1, select: { batch: { select: { kind: true, offeringId: true, offering: { select: { id: true, title: true } } } } } } } },
                    },
                  },
                },
              },
            },
          },
        },
      })
    : [];

  const claimAgreementIds = [...new Set(invoices.flatMap(invoice => invoice.claims.map(claim => claim.line.agreementId)))];
  const [visibleInvoices, visibleAgreements] = await Promise.all([
    tx.billingInvoice.findMany({ where: { AND: [scope.invoices, { id: { in: [...invIds] } }] }, select: { id: true } }),
    tx.billingAgreement.findMany({ where: { AND: [scope.agreements, { id: { in: claimAgreementIds } }] }, select: { id: true } }),
  ]);
  const visibleInvoiceIds = new Set(visibleInvoices.map(invoice => invoice.id));
  const visibleAgreementIds = new Set(visibleAgreements.map(agreement => agreement.id));
  const accIds = new Set<string>();
  const dealIds = new Set<string>();
  for (const inv of invoices) {
    for (const c of inv.claims) {
      const a = c.line.agreement;
      if (a.acceptanceId) accIds.add(a.acceptanceId);
      if (a.dealId) dealIds.add(a.dealId);
    }
  }
  const [projAllocs, trainEnrs] = await Promise.all([
    accIds.size || dealIds.size
      ? tx.projectAllocation.findMany({
          where: { OR: [...(accIds.size ? [{ acceptanceId: { in: [...accIds] } }] : []), ...(dealIds.size ? [{ dealRevenueId: { in: [...dealIds] } }] : [])] },
          select: { acceptanceId: true, dealRevenueId: true, lineKey: true, project: { select: { id: true, name: true } } },
        })
      : Promise.resolve([]),
    accIds.size || dealIds.size
      ? tx.trainingEnrollment.findMany({
          where: { OR: [...(accIds.size ? [{ acceptanceId: { in: [...accIds] } }] : []), ...(dealIds.size ? [{ dealRevenueId: { in: [...dealIds] } }] : [])] },
          select: { acceptanceId: true, acceptanceLine: true, dealRevenueId: true, placements: { orderBy: [{ startsOn: 'asc' }, { id: 'asc' }], take: 1, select: { batch: { select: { kind: true, offeringId: true, offering: { select: { id: true, title: true } } } } } } },
        })
      : Promise.resolve([]),
  ]);

  const invById = new Map(invoices.map(i => [i.id, i]));
  const slices: CollectionSlice[] = [];

  for (const p of payments) {
    const netMap = payInvNet.get(p.id) ?? new Map<string, ReturnType<typeof D>>();
    const totalPaid = D(String(p.amount));
    let totalAlloc = D();

    for (const [invId, rawNet] of netMap.entries()) {
      if (rawNet.lte(0)) continue;
      const allocAmt = totalAlloc.plus(rawNet).gt(totalPaid) ? totalPaid.minus(totalAlloc) : rawNet;
      if (allocAmt.lte(0)) continue;
      totalAlloc = totalAlloc.plus(allocAmt);

      const inv = invById.get(invId);
      const claims = inv?.claims ?? [];
      if (!claims.length) {
        slices.push({ ...emptyTarget(), paymentId: p.id, gross: allocAmt, taxableValue: D(), tax: D(), isUnallocated: false });
        continue;
      }
      const parts = apportion(allocAmt, claims.map(c => D(c.total)));
      for (let i = 0; i < claims.length; i++) {
        if (parts[i].lte(0)) continue;
        const a = claims[i].line.agreement;
        const lineKey = claims[i].line.lineKey;
        const target = emptyTarget();
        if (!visibleInvoiceIds.has(invId) || !visibleAgreementIds.has(a.id)) {
          slices.push({ ...target, paymentId: p.id, gross: parts[i], taxableValue: D(), tax: D(), isUnallocated: false });
          continue;
        }
        target.agreementId = a.id;
        const title = string(record(a.snapshot).title);
        target.agreementLabel = [title || agreementSources[a.source] || 'Commercial agreement',
          a.createdAt?.toISOString().slice(0, 10)].filter(Boolean).join(' ? ');

        const dealObj = a.deal ?? a.acceptance?.quotation?.deal ?? a.project?.deal ?? a.change?.order.project.deal ?? a.enrollment?.deal;
        if (dealObj) { target.dealId = dealObj.id; target.dealLabel = dealObj.title; }

        const directProj = a.project ?? a.change?.order.project;
        const linkedProj = directProj
          ?? projAllocs.find(pa => (a.acceptanceId && pa.acceptanceId === a.acceptanceId && pa.lineKey === lineKey) || (a.dealId && pa.dealRevenueId === a.dealId))?.project;
        if (linkedProj) { target.projectId = linkedProj.id; target.projectLabel = linkedProj.name; }

        const batch = a.enrollment?.placements[0]?.batch
          ?? trainEnrs.find(te => (a.acceptanceId && te.acceptanceId === a.acceptanceId && te.acceptanceLine === lineKey) || (a.dealId && te.dealRevenueId === a.dealId))?.placements[0]?.batch;
        if (batch?.kind === 'COURSE') { target.courseId = batch.offeringId; target.courseLabel = batch.offering.title; }
        if (batch?.kind === 'INTERNSHIP') { target.internshipId = batch.offeringId; target.internshipLabel = batch.offering.title; }

        slices.push({ ...target, paymentId: p.id, gross: parts[i], taxableValue: D(), tax: D(), isUnallocated: false });
      }
    }

    const unallocated = totalPaid.minus(totalAlloc);
    if (unallocated.gt(0)) {
      slices.push({ ...emptyTarget(), paymentId: p.id, gross: unallocated, taxableValue: D(), tax: D(), isUnallocated: true });
    }
  }
  return slices;
}

export function sliceMatchesFilters(s: CollectionSlice, f: ReportFilters): boolean {
  if (f.dealId && s.dealId !== f.dealId) return false;
  if (f.agreementId && s.agreementId !== f.agreementId) return false;
  if (f.projectId && s.projectId !== f.projectId) return false;
  if (f.courseId && s.courseId !== f.courseId) return false;
  if (f.internshipId && s.internshipId !== f.internshipId) return false;
  return true;
}

export function paymentCollectionDateStr(p: { methodKind: string; effectiveDate: Date; clearedAt: Date | null }) {
  const eff = istDateStr(p.effectiveDate), clr = p.clearedAt ? istDateStr(p.clearedAt) : null;
  return p.methodKind === 'CHEQUE' && clr && clr > eff ? clr : eff;
}
