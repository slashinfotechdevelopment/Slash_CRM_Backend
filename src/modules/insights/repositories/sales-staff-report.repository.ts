import { D } from '../../quotations/utils/quotation-calculation.util';
import { points, type Report } from '../types/insight-contract.types';
import { date, iso, type ReportContext } from '../utils/insight-query.util';
import { salesLeadCohort, salesQuoteCohort } from './sales-performance.repository';

export async function salesStaffReport(c: ReportContext, key: string): Promise<Report> {
  const { tx, skip, size: take } = c;
  if (key === 'sales-staff-leads') {
    const cohort = await salesLeadCohort(c);
    const converted = { AND: [cohort, { convertedAt: { not: null } }] };
    const where = c.filters.part === 'CONVERTED' ? converted : cohort;
    const [rows, all, done] = await Promise.all([
      tx.lead.findMany({ where, skip, take, orderBy: [{ leadDate: 'desc' }, { id: 'desc' }],
        select: { leadCode: true, leadDate: true, convertedAt: true, status: true } }),
      tx.lead.count({ where: cohort }),
      tx.lead.count({ where: converted }),
    ]);
    return { total: c.filters.part === 'CONVERTED' ? done : all, summary: points({
      'Leads in cohort': all, 'Converted leads': done, 'Lead conversion (%)': all ? D(done).div(all).mul(100).toFixed(2) : null,
    }), rows: rows.map(row => ({ Lead: row.leadCode, Date: date(row.leadDate), Status: row.status, Converted: iso(row.convertedAt) })) };
  }
  const where = await salesQuoteCohort(c);
  const [rows, groups] = await Promise.all([
    tx.quotationRevision.findMany({ where, skip, take, orderBy: [{ quotationDate: 'desc' }, { id: 'desc' }],
      select: { quotationDate: true, status: true, currency: true, grandTotal: true,
        quotation: { select: { number: true, draftReference: true } } } }),
    tx.quotationRevision.groupBy({ where, by: ['status', 'currency'], _count: true, _sum: { grandTotal: true } }),
  ]);
  return { total: groups.reduce((sum, row) => sum + row._count, 0),
    summary: groups.map(row => ({ label: row.status + ' quotation value', value: row._sum.grandTotal?.toFixed(2) ?? null, unit: row.currency })),
    rows: rows.map(row => ({ Quotation: row.quotation.number ?? row.quotation.draftReference, Date: date(row.quotationDate),
      Status: row.status, Currency: row.currency, Total: row.grandTotal.toFixed(2) })) };
}
