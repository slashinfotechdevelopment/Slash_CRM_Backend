import { BadRequestException } from '@nestjs/common';
import { DiscountType, TaxTreatment } from '../../generated/prisma/enums';
import { coursePricing } from './utils/course-pricing.util';

describe('Course Decimal pricing', () => {
  const base = {
    fee: '1000.00',
    registrationFee: '100.00',
    discountType: DiscountType.PERCENT,
    discountValue: '10',
    currency: 'INR',
  };
  it.each([
    [TaxTreatment.EXCLUSIVE, '180.00', '1180.00', '1000.00'],
    [TaxTreatment.INCLUSIVE, '152.54', '1000.00', '847.46'],
  ] as const)(
    'calculates %s tax using additive registration and a base-fee discount',
    (taxTreatment, taxAmount, finalPayableAmount, taxableAmount) => {
      expect(
        coursePricing({ ...base, taxTreatment, taxRate: '18' }),
      ).toMatchObject({
        discountAmount: '100.00',
        registrationFee: '100.00',
        taxAmount,
        finalPayableAmount,
        taxableAmount,
      });
    },
  );
  it('rounds to cents half up and validates discount/tax configuration', () => {
    expect(
      coursePricing({
        fee: '0.05',
        discountType: DiscountType.PERCENT,
        discountValue: '10',
        currency: 'INR',
      }).discountAmount,
    ).toBe('0.01');
    expect(() => coursePricing({ ...base, discountValue: '100.0001' })).toThrow(
      BadRequestException,
    );
    expect(() =>
      coursePricing({
        ...base,
        discountType: DiscountType.FIXED,
        discountValue: '1000.01',
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      coursePricing({ ...base, taxTreatment: TaxTreatment.EXCLUSIVE }),
    ).toThrow(BadRequestException);
    expect(() => coursePricing({ ...base, registrationFee: '-1' })).toThrow(
      BadRequestException,
    );
  });
});
