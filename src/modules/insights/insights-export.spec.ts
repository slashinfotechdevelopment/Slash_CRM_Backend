import { buffer } from 'node:stream/consumers';
import { inflateRawSync } from 'node:zlib';
import type { CommercialPdfService } from '../commercial-documents/services/commercial-pdf.service';
import type { Report } from './types/insight-contract.types';
import { InsightsExportService } from './services/insights-export.service';

function worksheet(bytes: Buffer) {
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const size = bytes.readUInt32LE(offset + 18);
    const nameEnd = offset + 30 + bytes.readUInt16LE(offset + 26);
    const dataStart = nameEnd + bytes.readUInt16LE(offset + 28);
    if (bytes.toString('ascii', offset + 30, nameEnd) === 'xl/worksheets/sheet1.xml')
      return inflateRawSync(bytes.subarray(dataStart, dataStart + size)).toString();
    offset = dataStart + size;
  }
  throw new Error('Worksheet missing');
}

it('preserves signed summary amounts in CSV, XLSX and PDF while escaping spreadsheet expressions', async () => {
  const render = jest.fn().mockResolvedValue(Buffer.from('%PDF'));
  const service = new InsightsExportService({ render } as unknown as CommercialPdfService);
  const data: Report = { total: 2, rows: [{ Record: '=SUM(1,2)', Amount: '-12.50' }],
    summary: [{ label: 'Signed balance', value: '-12.50', unit: 'INR' }] };

  const csv = await service.file('aging', 'Aging', data, 'csv', null);
  const csvText = (await buffer(csv.getStream())).toString();
  expect(csvText).toContain('"Matching records","2",""');
  expect(csvText).toContain('"Signed balance","-12.50","INR"');
  expect(csvText).toContain("\"'=SUM(1,2)\",\"-12.50\"");

  const xlsx = await service.file('aging', 'Aging', data, 'xlsx', null);
  const sheet = worksheet(await buffer(xlsx.getStream()));
  expect(sheet).toMatch(/Matching records<.*>2</);
  expect(sheet).toMatch(/Signed balance<.*>-12\.50<.*>INR</);
  expect(sheet).toContain('<c t="inlineStr"><is><t xml:space="preserve">=SUM(1,2)</t></is></c>');
  expect(sheet).not.toContain('<f>');

  const pdf = await service.file('aging', 'Aging', data, 'pdf', null);
  expect(pdf.getHeaders().type).toBe('application/pdf');
  expect(render).toHaveBeenCalledWith('PROPOSAL', expect.objectContaining({ sections: [
    { type: 'table', rows: [['Summary', 'Value', 'Unit'], ['Matching records', '2', ''], ['Signed balance', '-12.50', 'INR']] },
    { type: 'table', rows: [['Record', 'Amount'], ['=SUM(1,2)', '-12.50']] },
  ] }), expect.anything(), false, null);
});

it('omits technical report identifiers in CSV, XLSX and PDF while preserving business references', async () => {
  const render = jest.fn().mockResolvedValue(Buffer.from('%PDF'));
  const service = new InsightsExportService({ render } as unknown as CommercialPdfService);
  const identifier = 'c123456789012345678901234';
  const data: Report = {
    total: 2, rows: [
      { 'Record ID': identifier, Record: identifier, Invoice: 'INV-2026-42', State: 'PENDING_APPROVAL', Amount: '-12.50' },
      { 'Record ID': identifier, Record: 'LEAD263', Invoice: 'INV-2026-43', State: 'ACTIVE', Amount: '42.00' },
    ],
  };

  const csv = (await buffer((await service.file('collections', 'Collections', data, 'csv', null)).getStream())).toString();
  expect(csv).not.toContain(identifier);
  expect(csv).not.toContain('Record ID');
  expect(csv).toContain('"Reference unavailable","INV-2026-42","Pending approval","-12.50"');
  expect(csv).toContain('"LEAD263","INV-2026-43","Active","42.00"');

  const xlsx = worksheet(await buffer((await service.file('collections', 'Collections', data, 'xlsx', null)).getStream()));
  expect(xlsx).not.toContain(identifier);
  expect(xlsx).toContain('INV-2026-42');
  expect(xlsx).toContain('>-12.50</t>');

  await service.file('collections', 'Collections', data, 'pdf', null);
  expect(render).toHaveBeenCalledWith('PROPOSAL', expect.objectContaining({ sections: expect.arrayContaining([
    { type: 'table', rows: [
      ['Record', 'Invoice', 'State', 'Amount'], ['Reference unavailable', 'INV-2026-42', 'Pending approval', '-12.50'],
      ['LEAD263', 'INV-2026-43', 'Active', '42.00'],
    ] },
  ]) }), expect.anything(), false, null);
});
