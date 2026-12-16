import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { records } from '../../commercial-engagement/utils/acceptance-values.util';
import { D, amountLimit, fixed, rounded } from '../../quotations/utils/quotation-calculation.util';
import { bad, decimal, requiredText } from '../../settings/utils/settings-input.util';

export { D, fixed, rounded };
export const json = (value: unknown): Prisma.InputJsonObject => JSON.parse(JSON.stringify(value));
export const digest = (value: unknown) => hash(records(json(value)));

export const money = (value: unknown, label = 'payment amount') =>
  D(decimal(value, label, 2, amountLimit));

export function inr(value: unknown) {
  if (value === undefined || value === null) return 'INR';
  if (String(value).toUpperCase() !== 'INR') bad('INR payment currency');
  return 'INR';
}

export function operationDigest(key: unknown, label = 'idempotency key') {
  const cleaned = requiredText(key, label, 64, /^[a-zA-Z0-9_.:-]{8,64}$/);
  return hash(cleaned);
}

export function normalizeRef(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  if (s.length > 100) throw new BadRequestException('Payment reference exceeds 100 characters.');
  return s.replace(/[\s-]+/g, '').toUpperCase();
}

export function referenceUniqueKey(
  methodKind: string,
  bankAccountId: string | null | undefined,
  normalizedRef: string | null,
  status: string,
): string | null {
  if (!normalizedRef || methodKind === 'CASH') return null;
  if (['REJECTED', 'FAILED', 'BOUNCED'].includes(status)) return null;
  return `${methodKind}:${bankAccountId || 'NONE'}:${normalizedRef}`;
}

export function requireNonCashReference(methodKind: string, rawRef: unknown, label = 'payment reference') {
  const norm = normalizeRef(rawRef);
  if (methodKind !== 'CASH' && !norm) {
    throw new ConflictException(`A non-empty ${label} (UTR/cheque/transaction reference) is required for ${methodKind}.`);
  }
  return { raw: rawRef ? String(rawRef).trim().slice(0, 100) : null, norm };
}

export function apportion(total: Prisma.Decimal, weights: Prisma.Decimal[]) {
  const target = total.mul(100);
  const denominator = weights.reduce((sum, v) => sum.plus(v), D());
  if (denominator.eq(0)) return weights.map(() => D());
  const portions = weights.map((weight, index) => {
    const exact = target.mul(weight).div(denominator);
    return { index, cents: exact.floor(), remainder: exact.minus(exact.floor()) };
  });
  const extra = target.minus(portions.reduce((sum, row) => sum.plus(row.cents), D())).toNumber();
  const ranked = [...portions].sort((a, b) => b.remainder.cmp(a.remainder) || a.index - b.index);
  for (const row of ranked.slice(0, extra)) row.cents = row.cents.plus(1);
  return portions.map(row => row.cents.div(100));
}

export function methodKindFromSettings(code: string, name: string): string {
  const token = `${code} ${name}`.toUpperCase();
  if (token.includes('CASH')) return 'CASH';
  if (token.includes('UPI') || token.includes('GPAY') || token.includes('PHONEPE') || token.includes('QR')) return 'UPI';
  if (token.includes('CHEQUE') || token.includes('CHECK') || token.includes('DD')) return 'CHEQUE';
  if (token.includes('CARD') || token.includes('POS')) return 'CARD';
  if (token.includes('GATEWAY') || token.includes('RAZORPAY') || token.includes('ONLINE')) return 'GATEWAY';
  if (token.includes('BANK') || token.includes('NEFT') || token.includes('RTGS') || token.includes('IMPS') || token.includes('TRANSFER') || token.includes('WIRE'))
    return 'BANK_TRANSFER';
  return 'OTHER';
}
