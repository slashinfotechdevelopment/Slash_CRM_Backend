import { BadRequestException } from '@nestjs/common';
import { Prisma, type OfferingPlan, type ServiceOffering } from '../../../generated/prisma/client';
import type { DealPricingKind } from '../../../generated/prisma/enums';
import { coursePricing } from '../../catalog/utils/course-pricing.util';
import type { DealPricingDto } from '../dto/deal.dto';

const Exact = Prisma.Decimal.clone({ precision: 40 });
const maximum = new Exact('99999999999999.99');
const money = (value: Prisma.Decimal | string | null | undefined, required = false) => {
  if (value == null && required) throw new BadRequestException('Provide the agreed commercial amount.');
  const amount = new Exact(value ?? '0');
  if (!amount.isFinite() || amount.lt(0) || amount.gt(maximum) || amount.decimalPlaces() > 2)
    throw new BadRequestException('The amount exceeds supported monetary precision.');
  return amount.toFixed(2);
};

export function dealPricing(offering: ServiceOffering, plan: OfferingPlan | null, input: DealPricingDto = {}) {
  const kind: DealPricingKind | null | undefined =
    offering.type === 'DEVELOPMENT' ? offering.pricingModel : offering.type === 'COURSE' ? 'COURSE' : plan?.financialType;
  if (!kind) throw new BadRequestException('This offering has incomplete financial terms.');
  const hourly = kind === 'HOURLY';
  const stipend = kind === 'STIPEND_BASED';
  const noPayable = stipend || kind === 'FREE';
  const currency = input.currency ?? plan?.currency ?? offering.priceCurrency;
  if (!currency) throw new BadRequestException('Choose a currency for the agreed terms.');
  if (!hourly && (input.hourlyRate != null || input.estimatedHours != null))
    throw new BadRequestException('Hourly rate and hours apply to hourly engagements.');
  if (hourly && input.baseAmount != null)
    throw new BadRequestException('Use the agreed hourly rate and estimated hours for this engagement.');
  if (!stipend && (input.stipendAmount != null || input.stipendFrequency != null))
    throw new BadRequestException('Stipend terms require a stipend internship plan.');
  const customerTerms = ['baseAmount', 'registrationFee', 'discountType', 'discountValue', 'taxTreatment', 'taxRate'] as const;
  if (noPayable && customerTerms.some(key => input[key] !== undefined))
    throw new BadRequestException('Free and stipend engagements have zero customer payable.');

  const hourlyRate = hourly ? money(input.hourlyRate ?? offering.startingPrice, true) : null;
  const estimatedHours = hourly ? input.estimatedHours : null;
  if (hourly && (!estimatedHours || !new Exact(estimatedHours).gt(0)))
    throw new BadRequestException('Provide positive estimated hours.');
  const estimated = hourlyRate && estimatedHours
    ? new Exact(hourlyRate).mul(estimatedHours).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    : null;
  const fee = noPayable ? '0.00' : money(estimated ?? input.baseAmount ?? plan?.fee ??
    (kind === 'FIXED' ? offering.startingPrice : null), true);
  const discountType = input.discountType === undefined ? plan?.discountType ?? null : input.discountType;
  const discountValue = input.discountValue === undefined
    ? (input.discountType === undefined || input.discountType === plan?.discountType ? plan?.discountValue?.toString() ?? null : null)
    : input.discountValue;
  const taxTreatment = input.taxTreatment ?? plan?.taxTreatment ?? 'NONE';
  const taxRate = input.taxRate === undefined ? (input.taxTreatment === 'NONE' ? null : plan?.taxRate?.toString() ?? null) : input.taxRate;
  const values = coursePricing({
    currency, fee, registrationFee: input.registrationFee ?? plan?.registrationFee,
    discountType, discountValue, taxTreatment, taxRate,
  });
  const stipendAmount = stipend ? money(input.stipendAmount ?? plan?.stipendAmount, true) : null;
  const stipendFrequency = stipend ? input.stipendFrequency ?? plan?.stipendFrequency ?? null : null;
  if (stipend && (!stipendFrequency || !new Exact(stipendAmount!).gt(0)))
    throw new BadRequestException('Provide a positive stipend and payment frequency.');
  if (noPayable && !new Exact(values.finalPayableAmount).isZero())
    throw new BadRequestException('Free and stipend engagements have zero customer payable.');
  return {
    pricingKind: kind, currency, baseAmount: values.baseCourseFee, hourlyRate, estimatedHours,
    registrationFee: values.registrationFee, discountType, discountValue, discountAmount: values.discountAmount,
    taxTreatment, taxRate, taxAmount: values.taxAmount, customerPayable: money(values.finalPayableAmount),
    stipendAmount, stipendFrequency,
  };
}
