import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { InternshipFinancialType, StipendFrequency, TaxTreatment } from '../../../generated/prisma/enums';
import { coursePricing } from './course-pricing.util';

type Amount = string | Prisma.Decimal;
type Terms = Parameters<typeof coursePricing>[0] & {
  financialType?: InternshipFinancialType | null;
  stipendAmount?: Amount | null;
  stipendFrequency?: StipendFrequency | null;
};

export function validateInternshipFinancials(terms: Terms) {
  const { financialType, stipendAmount, stipendFrequency } = terms;
  if (financialType === InternshipFinancialType.FEE_BASED) {
    if (stipendAmount != null || stipendFrequency != null)
      throw new BadRequestException('Fee-based plans cannot include a stipend.');
    return;
  }
  if (financialType !== InternshipFinancialType.FREE &&
      financialType !== InternshipFinancialType.STIPEND_BASED)
    throw new BadRequestException('Select an internship financial type.');
  if (!new Prisma.Decimal(terms.fee).isZero() ||
      !new Prisma.Decimal(terms.registrationFee ?? 0).isZero() ||
      terms.discountType != null || terms.discountValue != null ||
      (terms.taxTreatment ?? TaxTreatment.NONE) !== TaxTreatment.NONE ||
      terms.taxRate != null)
    throw new BadRequestException('Free and stipend-based plans cannot charge customer fees, discounts or tax.');
  if (financialType === InternshipFinancialType.FREE) {
    if (stipendAmount != null || stipendFrequency != null)
      throw new BadRequestException('Free plans cannot include a stipend.');
    return;
  }
  if (stipendAmount == null || !new Prisma.Decimal(stipendAmount).gt(0) || !stipendFrequency)
    throw new BadRequestException('A positive stipend amount and frequency are required.');
}
