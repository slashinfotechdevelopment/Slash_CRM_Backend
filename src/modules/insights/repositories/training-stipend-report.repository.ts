import { D } from '../../quotations/utils/quotation-calculation.util';
import type { Report } from '../types/insight-contract.types';
import { date, type ReportContext } from '../utils/insight-query.util';
import { financialTrainingEnrollment } from './training-financial-scope.repository';

export async function trainingStipendReport(c: ReportContext): Promise<Report> {
  const { tx, grants, access, actor } = c;
  const where = { enrollment: await financialTrainingEnrollment(c, 'INTERNSHIP', true) };
  const [stipends, disbursements] = await Promise.all([
    tx.trainingStipend.findMany({ where, orderBy: [{ id: 'asc' }], select: { id: true, status: true, currency: true,
      amount: true, adjustments: { select: { amount: true } } } }),
    grants.can('payments.disburse_stipend') ? tx.stipendDisbursement.findMany({
      where: { stipend: where, enrollment: { placements: { some: { activeSlot: 1, batch: await access.payments.stipendBatchFilter(tx, actor) } } } },
      orderBy: [{ id: 'asc' }], select: { id: true, status: true, currency: true, amount: true, effectiveDate: true },
    }) : [],
  ]);
  const sums = new Map<string, { label: string; unit: string; value: ReturnType<typeof D> }>();
  const add = (label: string, unit: string, value: ReturnType<typeof D>) => {
    const key = label + '/' + unit;
    sums.set(key, { label, unit, value: (sums.get(key)?.value ?? D()).plus(value) });
  };
  const rows = [
    ...stipends.map(row => {
      const amount = row.adjustments.reduce((current, adjustment) => current.plus(adjustment.amount), D(row.amount));
      add('Stipend · ' + row.status, row.currency, amount);
      return { Record: row.id, Type: 'Stipend', Status: row.status, Currency: row.currency, Amount: amount.toFixed(2), Effective: null };
    }),
    ...disbursements.map(row => {
      add('Disbursement · ' + row.status, row.currency, D(row.amount));
      return { Record: row.id, Type: 'Disbursement', Status: row.status, Currency: row.currency, Amount: row.amount.toFixed(2),
        Effective: date(row.effectiveDate) };
    }),
  ];
  return { total: rows.length, rows: rows.slice(c.skip, c.skip + c.size),
    summary: [...sums.values()].map(row => ({ ...row, value: row.value.toFixed(2) })) };
}
