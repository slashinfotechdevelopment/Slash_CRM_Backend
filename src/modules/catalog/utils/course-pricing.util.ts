import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { DiscountType, TaxTreatment } from '../../../generated/prisma/enums';

type Money = Prisma.Decimal | string;
interface PriceTerms {
  fee: Money;
  registrationFee?: Money;
  discountType?: DiscountType | null;
  discountValue?: Money | null;
  taxTreatment?: TaxTreatment;
  taxRate?: Money | null;
  currency: string;
}

const currencies = new Set(Intl.supportedValuesOf('currency'));
const ExactDecimal = Prisma.Decimal.clone({ precision: 40 });
const zero = new ExactDecimal(0);
const round = (amount: Prisma.Decimal) =>
  amount.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
const decimal = (value: Money, places: number) => {
  let result: Prisma.Decimal;
  try {
    result = new ExactDecimal(value);
  } catch {
    throw new BadRequestException('Invalid decimal amount.');
  }
  if (!result.isFinite() || result.lt(0) || result.decimalPlaces() > places)
    throw new BadRequestException('Invalid decimal amount or precision.');
  return result;
};

export function coursePricing(terms: PriceTerms) {
  if (!currencies.has(terms.currency))
    throw new BadRequestException('Unsupported currency.');
  const fee = decimal(terms.fee, 2);
  const registration = decimal(terms.registrationFee ?? '0', 2);
  if (
    (terms.discountType == null && terms.discountValue != null) ||
    (terms.discountType != null && terms.discountValue == null)
  )
    throw new BadRequestException(
      'Provide both discount type and value, or clear both.',
    );
  let discount = zero;
  if (terms.discountType != null && terms.discountValue != null) {
    const value = decimal(
      terms.discountValue,
      terms.discountType === DiscountType.FIXED ? 2 : 4,
    );
    if (terms.discountType === DiscountType.PERCENT && value.gt(100))
      throw new BadRequestException('Discount percentage cannot exceed 100.');
    if (terms.discountType === DiscountType.FIXED && value.gt(fee))
      throw new BadRequestException('Fixed discount cannot exceed course fee.');
    discount =
      terms.discountType === DiscountType.PERCENT
        ? round(fee.mul(value).div(100))
        : value;
  }
  const discounted = fee.minus(discount);
  const subtotal = discounted.plus(registration);
  const treatment = terms.taxTreatment ?? TaxTreatment.NONE;
  if (
    (treatment === TaxTreatment.NONE && terms.taxRate != null) ||
    (treatment !== TaxTreatment.NONE && terms.taxRate == null)
  )
    throw new BadRequestException(
      'Tax rate is required only for inclusive or exclusive tax.',
    );
  const rate = decimal(terms.taxRate ?? '0', 4);
  if (rate.gt(100))
    throw new BadRequestException('Tax rate cannot exceed 100%.');
  const tax =
    treatment === TaxTreatment.INCLUSIVE
      ? round(subtotal.mul(rate).div(rate.plus(100)))
      : round(subtotal.mul(rate).div(100));
  return {
    baseCourseFee: fee.toFixed(2),
    discountAmount: discount.toFixed(2),
    discountedCourseFee: discounted.toFixed(2),
    registrationFee: registration.toFixed(2),
    taxableAmount: (treatment === TaxTreatment.INCLUSIVE
      ? subtotal.minus(tax)
      : subtotal
    ).toFixed(2),
    taxAmount: tax.toFixed(2),
    finalPayableAmount: (treatment === TaxTreatment.EXCLUSIVE
      ? subtotal.plus(tax)
      : subtotal
    ).toFixed(2),
    currency: terms.currency,
  };
}
