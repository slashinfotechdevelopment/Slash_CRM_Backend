import type { Prisma } from '../../../generated/prisma/client';
import type { QueryContext } from '../utils/insight-query.util';

export async function paymentProjectAgreement(c: QueryContext, project: Prisma.ProjectWhereInput, exporting = false) {
  const { tx, actor, access } = c;
  return { AND: [await access.payments.agreementLookupWhere(tx, actor, exporting ? 'payments.export' : 'payments.reports'),
    { OR: [{ project }, { change: { order: { project } } }] }] } satisfies Prisma.BillingAgreementWhereInput;
}

export async function paymentProjectOptions(c: QueryContext, id: string | undefined, name: Prisma.StringFilter | undefined,
  pagination: { skip: number; take: number }) {
  const { tx, actor, access } = c;
  const payment = await access.payment(tx, actor);
  const [invoice, agreement] = await Promise.all([
    access.payments.invoiceLookupWhere(tx, actor, 'payments.reports'),
    access.payments.agreementLookupWhere(tx, actor, 'payments.reports'),
  ]);
  const throughAgreement = { AND: [agreement, { OR: [
    { paymentRecords: { some: payment } },
    { lines: { some: { claims: { some: { invoice: { AND: [invoice, { paymentAllocations: { some: { payment } } }] } } } } } },
  ] }] } satisfies Prisma.BillingAgreementWhereInput;
  return tx.project.findMany({
    where: { id, name, OR: [{ billingAgreement: throughAgreement },
      { changeOrders: { some: { acceptance: { billingAgreement: throughAgreement } } } },
      { allocations: { some: { OR: [
        { acceptance: { billingAgreement: throughAgreement } }, { dealRevenue: { billingAgreement: throughAgreement } },
      ] } } }],
    }, ...pagination, orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, name: true },
  });
}
