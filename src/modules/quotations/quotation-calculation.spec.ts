import { D, paymentAmounts, profitability, quotationTotals, readDiscount, type CommercialLine, type Tax } from './utils/quotation-calculation.util';

const noTax: Tax = { mode: 'NONE', classification: 'OUT_OF_SCOPE', components: [] };
function line(key: string, rate: string, patch: Partial<CommercialLine> = {}): CommercialLine {
  return { key, rate, pricing: 'FIXED', description: key, unit: 'item', quantity: '1', source: 'CUSTOM',
    duration: null, sacHsn: null, discount: null, optional: false, selected: true, tax: noTax, ...patch };
}

describe('quotation monetary calculations', () => {
  it('uses Decimal for fixed, hourly estimates, quantity, duration and negotiated amounts', () => {
    const result = quotationTotals([
      line('fixed', '20.10'),
      line('hours', '19.99', { pricing: 'HOURLY', quantity: '1.10' }),
      line('pieces', '0.10', { pricing: 'QUANTITY', quantity: '3' }),
      line('duration', '20', { pricing: 'DURATION', quantity: '2', duration: '1.25' }),
      line('agreement', '45.60', { pricing: 'NEGOTIATED' }),
    ], null);
    expect(result.selected.items.map(item => item.gross)).toEqual(['20.10', '21.99', '0.30', '50.00', '45.60']);
    expect(result.selected.grandTotal).toBe('137.99');
  });

  it('reconciles mixed inclusive and exclusive GST with separately reported components', () => {
    const result = quotationTotals([
      line('local', '118', { tax: { mode: 'INCLUSIVE', classification: 'TAXABLE', components: [
        { kind: 'CGST', rate: '9' }, { kind: 'SGST', rate: '9' }] } }),
      line('interstate', '100', { tax: { mode: 'EXCLUSIVE', classification: 'TAXABLE', components: [{ kind: 'IGST', rate: '5' }] } }),
    ], null);
    expect(result.selected).toMatchObject({ net: '200.00', tax: '23.00', grandTotal: '223.00' });
    expect(result.selected.items[0].components.map(x => x.amount)).toEqual(['9.00', '9.00']);
    expect(result.selected.items[1].components[0].amount).toBe('5.00');
  });

  it('allocates an overall discount across post-line-discount amounts in deterministic cents', () => {
    const result = quotationTotals([
      line('first', '2', { discount: { type: 'PERCENT', value: '50' } }),
      line('second', '1'), line('third', '1'),
      line('free', '0', { source: 'FREE' }),
    ], { type: 'FIXED', value: '0.02' });
    expect(result.selected.items.map(x => x.overallDiscount)).toEqual(['0.01', '0.01', '0.00', '0.00']);
    expect(result.selected).toMatchObject({ itemDiscount: '1.00', overallDiscount: '0.02', effectiveDiscount: '25.5000', grandTotal: '2.98' });
  });

  it('assigns a single fractional tax cent exactly once', () => {
    const result = quotationTotals([line('currency-cent', '0.05', { tax: {
      mode: 'EXCLUSIVE', classification: 'TAXABLE', components: [{ kind: 'CGST', rate: '9' }, { kind: 'SGST', rate: '9' }],
    } })], null).selected;
    expect(result.items[0].components.map(x => x.amount)).toEqual(['0.01', '0.00']);
    expect(result).toMatchObject({ net: '0.05', tax: '0.01', grandTotal: '0.06' });
  });

  it('separates potential optional value from selected payables and validates selection', () => {
    const items = [line('base', '100'), line('addon', '25', { optional: true, selected: false })];
    const notSelected = quotationTotals(items, { type: 'PERCENT', value: '20' });
    expect(notSelected.required.grandTotal).toBe('100.00');
    expect(notSelected.optional.grandTotal).toBe('25.00');
    expect(notSelected.selected.grandTotal).toBe('80.00');
    expect(quotationTotals(items, { type: 'PERCENT', value: '20' }, ['addon']).selected.grandTotal).toBe('100.00');
    expect(() => quotationTotals(items, null, ['base'])).toThrow('optional selection');
    expect(() => quotationTotals(items, null, ['addon', 'addon'])).toThrow('optional selection');
  });

  it('rejects invalid and excessive discounts and aggregate monetary overflow', () => {
    expect(() => readDiscount({ type: 'PERCENT', value: '100.0001' })).toThrow('discount');
    expect(() => readDiscount({ type: 'FIXED', value: '-1' })).toThrow('discount');
    expect(() => quotationTotals([line('x', '1')], { type: 'FIXED', value: '1.01' })).toThrow('discount larger');
    expect(() => quotationTotals([line('a', '99999999999999.99'), line('b', '1')], null)).toThrow('quotation amount');
  });

  it.each([
    ['NONE', null, '0.00', '10.05'],
    ['PERCENT', '50', '5.03', '5.02'],
    ['FIXED', '2.22', '2.22', '7.83'],
    ['FULL', null, '10.05', '0.00'],
  ] as const)('reconciles %s advance and final payment', (mode, value, advance, final) => {
    expect(paymentAmounts('10.05', { mode, value })).toEqual({ advance, final });
  });

  it('rejects excess advances and handles a loss and zero revenue', () => {
    expect(() => paymentAmounts('10', { mode: 'FIXED', value: '20' })).toThrow('advance');
    expect(profitability('100', D('105'))).toMatchObject({ estimatedGrossProfit: '-5.00', marginPercent: '-5.00' });
    expect(profitability('0', D('12.34'))).toMatchObject({ estimatedGrossProfit: '-12.34', marginPercent: null });
  });
});
