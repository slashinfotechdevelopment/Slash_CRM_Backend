import { buffer } from 'node:stream/consumers';
import { inflateRawSync } from 'node:zlib';
import { PaymentExportsService } from './services/payment-exports.service';
import type { PaymentStatementsService } from './services/payment-statements.service';
import type { PaymentAccessService } from './services/payment-access.service';
import type { PaymentReportsService } from './services/payment-reports.service';
import type { QuotationTransactionsService } from '../quotations/services/quotation-transactions.service';

function worksheet(bytes: Buffer) {
  for (let offset = 0; bytes.readUInt32LE(offset) === 0x04034b50;) {
    const length = bytes.readUInt32LE(offset + 18);
    const start = offset + 30 + bytes.readUInt16LE(offset + 26);
    if (bytes.toString('ascii', offset + 30, start) === 'xl/worksheets/sheet1.xml')
      return inflateRawSync(bytes.subarray(start, start + length)).toString();
    offset = start + length;
  }
  throw new Error('Worksheet missing.');
}

it('preserves payment decimal precision and encodes note and reference as literal spreadsheet text', async () => {
  const transactions = { db: { $transaction: (work: (tx: object) => Promise<unknown>) => work({}) } };
  const access = { requireGlobal: jest.fn().mockResolvedValue(undefined) };
  const statements = { clientStatement: jest.fn().mockResolvedValue({
    client: { displayName: 'Fixture client' }, from: '2026-12-01', to: '2026-12-10',
    entries: [{ date: '2026-12-10', entryType: 'REFUND', reference: '-0007', debit: '0.00',
      credit: '17.9000', runningBalance: '-17.9000', notes: '  \t=Total <account>\u000b' }],
  }) };
  const service = new PaymentExportsService(transactions as unknown as QuotationTransactionsService,
    access as unknown as PaymentAccessService, {} as PaymentReportsService, statements as unknown as PaymentStatementsService);
  const actor = { sub: 'fixture', userType: 'EMPLOYEE' };
  const args = { clientId: 'cmw1234567890123456789012' };
  const csv = (await buffer((await service.exportReport(actor, 'statement', 'csv', args)).getStream())).toString();
  expect(csv).toContain('"\x27-0007","0.00","17.9000","-17.9000","\x27  \t=Total <account>\u000b"');
  const xlsx = worksheet(await buffer((await service.exportReport(actor, 'statement', 'xlsx', args)).getStream()));
  expect(xlsx).toContain('<c t="inlineStr"><is><t xml:space="preserve">-17.9000</t></is></c>');
  expect(xlsx).toContain('<c t="inlineStr"><is><t xml:space="preserve">  \t=Total &lt;account&gt;</t></is></c>');
  expect(xlsx).not.toContain('<f>');
});
