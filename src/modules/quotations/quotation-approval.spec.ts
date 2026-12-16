import { Prisma, type QuotationApprovalRule } from '../../generated/prisma/client';
import { ruleMatches, QuotationApprovalPolicyService, type ApprovalInput } from './services/quotation-approval-policy.service';
import type { Tx } from '../settings/services/settings-store.service';
import type { QuotationAccessService } from './services/quotation-access.service';

const input: ApprovalInput = { currency: 'INR', departmentId: 'sales', businessTypes: ['CUSTOM'],
  effectiveDiscount: '8.0000', grandTotal: '100.00' };
const rule = (patch: Partial<QuotationApprovalRule> = {}): QuotationApprovalRule => ({
  id: 'rule', name: 'Approval rule', description: null, active: true, priority: 10, version: 1, amount: new Prisma.Decimal('100'),
  currency: 'INR', discount: new Prisma.Decimal('8'), matchMode: 'AND', departmentIds: ['sales'], businessTypes: ['CUSTOM'],
  roleIds: ['approver'], updatedById: 'staff', updatedAt: new Date(), ...patch,
});

describe('quotation approval matching', () => {
  it('matches inclusive boundaries in the same currency and filters department and business type', () => {
    expect(ruleMatches(rule(), input)).toBe(true);
    expect(ruleMatches(rule(), { ...input, currency: 'USD' })).toBe(false);
    expect(ruleMatches(rule(), { ...input, departmentId: 'other' })).toBe(false);
    expect(ruleMatches(rule(), { ...input, businessTypes: ['COURSE'] })).toBe(false);
  });

  it('evaluates AND and OR without inventing a threshold for an omitted condition', () => {
    const reduced = { ...input, grandTotal: '99.99' };
    expect(ruleMatches(rule(), reduced)).toBe(false);
    expect(ruleMatches(rule({ matchMode: 'OR' }), reduced)).toBe(true);
    expect(ruleMatches(rule({ amount: null, discount: null }), reduced)).toBe(true);
    expect(ruleMatches(rule({ active: false }), input)).toBe(false);
  });

  it('takes only the first matching explicit priority', async () => {
    const first = rule({ id: 'lowest', priority: 2 });
    const findMany = jest.fn().mockResolvedValue([rule({ id: 'nonmatching', priority: 1, currency: 'USD' }), first, rule()]);
    const tx = { quotationApprovalRule: { findMany } } as unknown as Tx;
    const policy = new QuotationApprovalPolicyService({} as QuotationAccessService);
    await expect(policy.evaluate(tx, input)).resolves.toEqual(first);
    expect(findMany).toHaveBeenCalledWith({ where: { active: true }, orderBy: { priority: 'asc' } });
  });
});
