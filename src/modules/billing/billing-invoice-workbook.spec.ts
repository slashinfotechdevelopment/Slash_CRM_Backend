import { inflateRawSync } from 'node:zlib';
import { invoiceWorkbook } from './utils/billing-invoice-workbook.util';

function worksheet(workbook: Buffer): string {
  let offset = 0;
  while (workbook.readUInt32LE(offset) === 0x04034b50) {
    const length = workbook.readUInt16LE(offset + 26);
    const compressedLength = workbook.readUInt32LE(offset + 18);
    const name = workbook.toString('ascii', offset + 30, offset + 30 + length);
    const start = offset + 30 + length + workbook.readUInt16LE(offset + 28);
    const end = start + compressedLength;
    if (name === 'xl/worksheets/sheet1.xml') {
      return inflateRawSync(workbook.subarray(start, end)).toString('utf8');
    }
    offset = end;
  }
  throw new Error('Workbook is missing its worksheet');
}

it('retains permitted whitespace, strips XML-invalid controls and writes formulas as string cells', () => {
  const input = '=label & <tag>\t\n\r\u0000\u0008\u000b\u000c\u001f\ufffe\uffff';
  const xml = worksheet(invoiceWorkbook([[input]]));
  expect(xml).toContain('<c t="inlineStr"><is><t xml:space="preserve">=label &amp; &lt;tag&gt;\t\n\r</t></is></c>');
});
