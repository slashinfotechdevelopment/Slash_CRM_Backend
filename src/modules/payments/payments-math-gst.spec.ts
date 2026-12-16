import { deflateRawSync, crc32 } from 'node:zlib';
import { BankDirection, ReconciliationTarget } from '../../generated/prisma/enums';
import { resolveExpectedGross } from './utils/bank-reconciliation.util';
import { parseBankStatementBuffer, sanitizeCsvText } from './utils/bank-statement-parser.util';
import { PaymentGstService } from './services/payment-gst.service';
import { apportion, D, fixed, normalizeRef, referenceUniqueKey, rounded } from './utils/payment-values.util';

function buildMinimalXlsx(sheetXml: string): Buffer {
  const files: [string, Buffer][] = [
    ['[Content_Types].xml', Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')],
    ['xl/worksheets/sheet1.xml', Buffer.from(sheetXml)],
  ];
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nb = Buffer.from(name, 'utf8'), comp = deflateRawSync(content), crc = crc32(content);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(content.length, 22); lh.writeUInt16LE(nb.length, 26);
    locals.push(lh, nb, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(content.length, 24);
    ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nb);
    offset += 30 + nb.length + comp.length;
  }
  const cdSize = centrals.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

function makeMockTx(opts: { taxRate?: string; taxClassification?: string; clientCountry?: string } = {}) {
  const rate = D(opts.taxRate ?? '18.00');
  const cls = opts.taxClassification ?? 'TAXABLE';
  return {
    organizationProfile: {
      findUnique: async () => ({
        gstin: '29ABCDE1234F1Z5', supplierState: '29', legalName: 'Slash Infotech Pvt Ltd',
        displayName: 'Slash Infotech', authorizedContact: 'Director',
        addresses: [{ line1: '100 MG Road', city: 'Bengaluru', country: 'IN' }],
      }),
    },
    client: {
      findUnique: async () => ({
        gstin: '29XYZDE1234F1Z5',
        addresses: [{ line1: '10 Church St', city: 'Bengaluru', country: opts.clientCountry ?? 'India' }],
      }),
    },
    billingInvoice: { findUnique: async () => null },
    billingAgreement: { findUnique: async () => null },
    organizationTaxVersion: {
      findFirst: async (args: { where: { taxCodeId: string; effectiveFrom: { lte: Date } } }) => {
        const dt = args.where.effectiveFrom.lte;
        const verRate = args.where.taxCodeId === 'cmtaxdated00001' && dt < new Date('2026-12-01T00:00:00Z') ? D('12.00') : rate;
        return { taxCodeId: args.where.taxCodeId, igst: verRate, cgst: verRate.div(2), sgst: verRate.div(2), taxCode: { classification: cls } };
      },
    },
  } as never;
}

describe('Phase 13 Payments Math, GST Rules 50-51 & Statement Parser', () => {
  it('apportions odd amounts cleanly and scopes referenceUniqueKey by active status', () => {
    const parts = apportion(D('100.00'), [D('1'), D('1'), D('1')]);
    expect(parts.map(fixed)).toEqual(['33.34', '33.33', '33.33']);
    expect(fixed(parts.reduce((s, x) => s.plus(x), D()))).toBe('100.00');

    const norm = normalizeRef(' utr 1234-ab ');
    expect(norm).toBe('UTR1234AB');
    expect(referenceUniqueKey('CASH', 'b1', norm, 'CONFIRMED')).toBeNull();
    expect(referenceUniqueKey('UPI', 'b1', norm, 'REJECTED')).toBeNull();
    expect(referenceUniqueKey('UPI', 'b1', norm, 'BOUNCED')).toBeNull();
    expect(referenceUniqueKey('UPI', 'b1', norm, 'CONFIRMED')).toBe('UPI:b1:UTR1234AB');
  });

  it('validates Section 13(2) time-of-supply, independent Rule 50 provisos & fail-closed boundaries', async () => {
    const gst = new PaymentGstService();
    const tx = makeMockTx();

    // Reject INVOICE_PAYMENT taxability on ADVANCE_RECEIPT & advance flags on INVOICE_PAYMENT
    await expect(gst.resolveAdvanceGst(tx, {
      clientId: 'c1', kind: 'ADVANCE_RECEIPT', amount: D('1000.00'), taxability: 'INVOICE_PAYMENT', description: 'Bad',
    })).rejects.toThrow(/Incompatible classification/i);
    await expect(gst.resolveAdvanceGst(tx, {
      clientId: 'c1', kind: 'INVOICE_PAYMENT', amount: D('1000.00'), taxability: 'TAXABLE',
    })).rejects.toThrow(/only to ADVANCE_RECEIPT/i);

    // Reject reverse charge, non-service SAC, UTGST intra-state, foreign client & missing rate without Rule 50
    await expect(gst.resolveAdvanceGst(tx, {
      clientId: 'c1', kind: 'ADVANCE_RECEIPT', amount: D('1180.00'), taxCodeId: 'cmtaxvalid00001', placeOfSupply: '29', sacCode: '998314', reverseCharge: true, description: 'RCM',
    })).rejects.toThrow(/Reverse-charge/i);
    await expect(gst.resolveAdvanceGst(tx, {
      clientId: 'c1', kind: 'ADVANCE_RECEIPT', amount: D('1180.00'), taxCodeId: 'cmtaxvalid00001', placeOfSupply: '29', sacCode: '847130', description: 'Goods',
    })).rejects.toThrow(/SAC starting with 99/i);
    await expect(gst.resolveAdvanceGst(makeMockTx({ clientCountry: 'US' }), {
      clientId: 'c1', kind: 'ADVANCE_RECEIPT', amount: D('1180.00'), taxCodeId: 'cmtaxvalid00001', placeOfSupply: '29', sacCode: '998314', description: 'Export',
    })).rejects.toThrow(/domestic Indian Client/i);
    await expect(gst.resolveAdvanceGst(tx, {
      clientId: 'c1', kind: 'ADVANCE_RECEIPT', amount: D('1180.00'), placeOfSupply: '29', sacCode: '998314', description: 'No tax code',
    })).rejects.toThrow(/Rule 50 Rate Indeterminable/i);

    // Historical effectiveDate time-of-supply lookup (Nov = 12%, Dec = 18%)
    const novAdv = await gst.resolveAdvanceGst(tx, {
      clientId: 'c1', kind: 'ADVANCE_RECEIPT', amount: D('1120.00'), effectiveDate: '2026-11-15',
      taxCodeId: 'cmtaxdated00001', placeOfSupply: '29', sacCode: '998314', description: 'Nov rate service',
    });
    expect(novAdv?.rate).toBe('12.00');
    expect(novAdv?.totalTax).toBe('120.00');

    // Independent Rule 50 proviso (i): rateIndeterminable preserves intra-state CGST+SGST
    const rateOnly = await gst.resolveAdvanceGst(tx, {
      clientId: 'c1', kind: 'ADVANCE_RECEIPT', amount: D('11800.00'), placeOfSupply: '29', sacCode: '998314',
      rateIndeterminable: true, description: 'Rate indeterminable local',
    });
    expect(rateOnly?.supplyType).toBe('INTRA_STATE');
    expect(rateOnly?.components).toEqual([{ kind: 'CGST', rate: '9.00', amount: '900.00' }, { kind: 'SGST', rate: '9.00', amount: '900.00' }]);

    // Independent Rule 50 proviso (ii): natureIndeterminable preserves 12% rate as IGST
    const natureOnly = await gst.resolveAdvanceGst(makeMockTx({ taxRate: '12.00' }), {
      clientId: 'c1', kind: 'ADVANCE_RECEIPT', amount: D('1120.00'), taxCodeId: 'cmtaxtwelve0001', sacCode: '998314',
      natureIndeterminable: true, description: 'Nature indeterminable 12%',
    });
    expect(natureOnly?.supplyType).toBe('INTER_STATE');
    expect(natureOnly?.placeOfSupply).toBe('97-Indeterminable');
    expect(natureOnly?.components).toEqual([{ kind: 'IGST', rate: '12.00', amount: '120.00' }]);
  });

  it('reconciles 0.05 INR split into five 0.01 slices, mixed release/reapply/refund & blocks orphan refund vouchers', () => {
    const gst = new PaymentGstService();
    const microSnap = {
      applicable: true, supplyType: 'INTRA_STATE', supplierGstin: '29ABCDE1234F1Z5', supplierState: '29',
      recipientGstin: '29XYZDE1234F1Z5', placeOfSupply: '29', sacCode: '998314', description: 'Micro adv',
      rate: '18.00', reverseCharge: false, grossAdvance: '0.05', taxableValue: '0.04', totalTax: '0.01',
      components: [{ kind: 'CGST', rate: '9.00', amount: '0.01' }, { kind: 'SGST', rate: '9.00', amount: '0.00' }],
    };
    const state = {
      utilizedGross: D(), utilizedTotalTax: D(), utilizedComponents: [D(), D()],
      invoicedCreditGross: D(), nonVoucherRefundedGross: D(), perInvoiceNet: new Map(),
    };
    const pay = { id: 'p1', kind: 'ADVANCE_RECEIPT', amount: D('0.05'), gstAdvanceSnapshot: microSnap };
    const inv1 = { id: 'i1', kind: 'INVOICE', number: 'INV-1' };
    const voucher = { number: 'RV-001', issuedAt: new Date('2026-12-01T00:00:00Z') };

    let totalSliceTax = D();
    for (let i = 0; i < 5; i++) {
      const adj = gst.buildAllocationAdjustment(pay, inv1, D('0.01'), voucher, state) as { taxAdjusted: string };
      totalSliceTax = totalSliceTax.plus(adj.taxAdjusted);
    }
    expect(fixed(totalSliceTax)).toBe('0.01');
    expect(fixed(state.utilizedTotalTax)).toBe('0.01');

    // Released funds were already applied to an issued invoice and require a commercial refund.
    const rel = gst.buildAllocationRelease(pay, inv1, D('0.03'), state) as { taxAdjusted: string };
    expect(gst.buildRefundVoucherGst(pay, D('0.03'), voucher, state)).toBeNull();
    const reapplied = gst.buildAllocationAdjustment(pay, inv1, D('0.03'), voucher, state) as { taxAdjusted: string };
    expect(fixed(totalSliceTax.minus(rel.taxAdjusted).plus(reapplied.taxAdjusted))).toBe('0.01');

    // Partial regular Refund Vouchers against never-invoiced collections conserve each paise.
    const unused = { ...state, utilizedGross: D(), utilizedTotalTax: D(), utilizedComponents: [D(), D()],
      invoicedCreditGross: D(), perInvoiceNet: new Map() };
    for (let i = 0; i < 5; i++) {
      const voucherGst = gst.buildRefundVoucherGst(pay, D('0.01'), voucher, unused) as {
        totalTax: string; components: { amount: string }[];
      };
      unused.utilizedGross = unused.utilizedGross.plus('0.01');
      unused.utilizedTotalTax = unused.utilizedTotalTax.plus(voucherGst.totalTax);
      unused.utilizedComponents = unused.utilizedComponents.map((component, index) => component.plus(voucherGst.components[index].amount));
    }
    expect(fixed(unused.utilizedTotalTax)).toBe('0.01');
    expect(unused.utilizedComponents.map(fixed)).toEqual(['0.01', '0.00']);

    // Missing original RECEIPT_VOUCHER or Credit-Note-released proceeds return null
    expect(gst.buildRefundVoucherGst(pay, D('0.02'), null)).toBeNull();
    const cnState = { ...state, utilizedGross: D('0.02'), utilizedTotalTax: D(), utilizedComponents: [D(), D()], invoicedCreditGross: D('0.03') };
    expect(gst.buildRefundVoucherGst(pay, D('0.03'), voucher, cnState)).toBeNull();
  });

  it('enforces reconciliation gross/net formulas & CSV/XLSX parser injection/XXE guards', () => {
    expect(resolveExpectedGross(BankDirection.CREDIT, ReconciliationTarget.CUSTOMER_PAYMENT, D('1950.00'), D('50.00'), '2000.00')).toBe('2000.00');
    expect(() => resolveExpectedGross(BankDirection.CREDIT, ReconciliationTarget.CUSTOMER_PAYMENT, D('1500.00'), D('0.00'), '1.00')).toThrow(/Inconsistent gross\/net/i);
    expect(resolveExpectedGross(BankDirection.DEBIT, ReconciliationTarget.PAYMENT_REFUND, D('1005.00'), D('5.00'), '1000.00')).toBe('1000.00');
    expect(() => resolveExpectedGross(BankDirection.DEBIT, ReconciliationTarget.CUSTOMER_PAYMENT, D('100.00'), D('0.00'))).toThrow(/CREDIT statement/i);

    expect(sanitizeCsvText('=CMD("calc")')).toBe("'=CMD(\"calc\")");
    const csv = Buffer.from('\uFEFFDate,Description,Reference,Credit,Debit\n2026-12-01,"=HYPERLINK(""x"")",UTR999,5000.00,\n02-12-2026,Refund out,RFD1,,1200.00\n');
    const parsedCsv = parseBankStatementBuffer('bank1', 'stmt.csv', csv);
    expect(parsedCsv.rows).toHaveLength(2);
    expect(parsedCsv.rows[0]).toMatchObject({ direction: 'CREDIT', amount: '5000.00', description: "'=HYPERLINK(\"x\")" });
    expect(parsedCsv.rows[1]).toMatchObject({ direction: 'DEBIT', amount: '1200.00', txDateStr: '2026-12-02' });
    const sheet = '<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Date</t></is></c><c r="B1" t="inlineStr"><is><t>Description</t></is></c><c r="C1" t="inlineStr"><is><t>Credit</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>2026-12-01</t></is></c><c r="B2" t="inlineStr"><is><t>NEFT Credit</t></is></c><c r="C2"><v>2500.50</v></c></row></sheetData></worksheet>';
    const parsedXlsx = parseBankStatementBuffer('bank1', 'stmt.xlsx', buildMinimalXlsx(sheet));
    expect(parsedXlsx.format).toBe('XLSX');
    expect(parsedXlsx.rows[0]).toMatchObject({ amount: '2500.50', direction: 'CREDIT' });
    expect(() => parseBankStatementBuffer('bank1', 'bad.xlsx', buildMinimalXlsx('<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><worksheet/>'))).toThrow(/Disallowed XML entity/);
  });

  it('rounds consistently with half-up paise precision', () => {
    expect(fixed(rounded(D('10.005')))).toBe('10.01');
  });
});
