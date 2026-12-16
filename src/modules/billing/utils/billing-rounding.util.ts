import { ConflictException } from '@nestjs/common';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { D, fixed, rounded } from '../../quotations/utils/quotation-calculation.util';
import type { Tx } from '../../settings/services/settings-store.service';

/**
 * Resolves document-level Credit Note rounding when an original invoice carries nonzero rounding.
 * Preserves agreement claim pre-rounding amounts while distributing invoice rounding cumulatively
 * so partial and full Credit Notes reconcile cleanly to the paise with zero uncollectible residual.
 */
export async function reconcileCreditRounding(
  tx: Tx,
  originalId: string,
  priorFinancial: Record<string, unknown>,
  rawTotalStr: string,
): Promise<{ totalBeforeRounding: string; rounding: string; total: string }> {
  const origBefore = D(string(priorFinancial.totalBeforeRounding) || string(priorFinancial.total));
  const origRounding = D(string(priorFinancial.rounding) || '0');
  const origFinal = D(string(priorFinancial.total));
  const currentRaw = D(rawTotalStr);

  if (origRounding.eq(0)) {
    return { totalBeforeRounding: fixed(currentRaw), rounding: '0.00', total: fixed(currentRaw) };
  }
  if (origBefore.lte(0)) throw new ConflictException('Original invoice subtotal must be positive for rounding reconciliation.');

  const existing = await tx.billingInvoice.findMany({
    where: { originalId, kind: 'CREDIT_NOTE', status: { in: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'ISSUED'] } },
    select: { financial: true },
  });

  let prevBefore = D();
  let prevRounding = D();
  let prevFinal = D();
  for (const row of existing) {
    const fin = record(row.financial);
    prevBefore = prevBefore.plus(D(string(fin.totalBeforeRounding) || string(fin.total) || '0'));
    prevRounding = prevRounding.plus(D(string(fin.rounding) || '0'));
    prevFinal = prevFinal.plus(D(string(fin.total) || '0'));
  }

  const cumBefore = prevBefore.plus(currentRaw);
  if (cumBefore.gt(origBefore)) {
    throw new ConflictException('Cumulative Credit Note amounts exceed the original invoice subtotal.');
  }

  const targetCumRounding = cumBefore.eq(origBefore)
    ? origRounding
    : rounded(origRounding.mul(cumBefore).div(origBefore));
  const creditRounding = targetCumRounding.minus(prevRounding);
  const docTotal = currentRaw.plus(creditRounding);

  if (docTotal.lte(0)) {
    throw new ConflictException('Credit Note total after rounding reconciliation must remain positive.');
  }
  if (prevFinal.plus(docTotal).gt(origFinal)) {
    throw new ConflictException('Cumulative Credit Notes exceed the original rounded invoice total.');
  }

  return {
    totalBeforeRounding: fixed(currentRaw),
    rounding: fixed(creditRounding),
    total: fixed(docTotal),
  };
}
