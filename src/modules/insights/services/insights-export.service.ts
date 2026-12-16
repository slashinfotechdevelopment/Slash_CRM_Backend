import { insightExportValue, visibleExportColumn } from '../utils/insight-export-presentation.util';
import { Injectable, StreamableFile } from '@nestjs/common';
import { invoiceWorkbook } from '../../billing/utils/billing-invoice-workbook.util';
import { CommercialPdfService } from '../../commercial-documents/services/commercial-pdf.service';
import { builtIn } from '../../commercial-documents/utils/document-template-config.util';
import { pdfFile } from '../../commercial-documents/services/issued-documents.service';
import { quoteSpreadsheetCsvCell, quoteSpreadsheetCsvDecimal } from '../../../common/utils/spreadsheet-csv.util';
import type { Report } from '../types/insight-contract.types';

export const exportFormats = ['csv', 'xlsx', 'pdf'] as const;
export type ExportFormat = typeof exportFormats[number];

@Injectable()
export class InsightsExportService {
  constructor(private readonly pdf: CommercialPdfService) {}

  async file(key: string, label: string, result: Report, format: ExportFormat, organization: { displayName: string | null; legalName: string | null } | null) {
    const headers = result.rows.length ? Object.keys(result.rows[0]).filter(visibleExportColumn) : ['Records'];
    const rows = [headers, ...result.rows.map(row => headers.map(header => insightExportValue(key, header, String(row[header] ?? ''), row.Type)))];
    const summary = [['Summary', 'Value', 'Unit'], ['Matching records', String(result.total), ''],
      ...(result.summary ?? []).map(point => [point.label, String(point.value ?? ''), point.unit ?? ''])];
    const basename = 'slash-' + key;
    if (format === 'pdf') return pdfFile(await this.pdf.render('PROPOSAL', {
      subject: label, documentLabel: 'CRM Report', organization, sections: [
        { type: 'table', rows: summary }, { type: 'table', rows },
      ],
    }, { ...builtIn('CORPORATE'), orientation: 'landscape' }, false, null), basename);
    const xlsx = format === 'xlsx';
    const csv = () => Buffer.from('\uFEFF' + [
      headers.map(quoteSpreadsheetCsvCell), ...rows.slice(1).map(row => row.map(quoteSpreadsheetCsvDecimal)), [],
      summary[0].map(quoteSpreadsheetCsvCell),
      ...summary.slice(1).map(([name, value, unit]) =>
        [quoteSpreadsheetCsvCell(name), quoteSpreadsheetCsvDecimal(value), quoteSpreadsheetCsvCell(unit)]),
    ].map(row => row.join(',')).join('\r\n'));
    return new StreamableFile(xlsx ? invoiceWorkbook([...rows, [], ...summary], 'CRM report') : csv(), {
      type: xlsx ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv; charset=utf-8',
      disposition: 'attachment; filename="' + basename + '.' + format + '"',
    });
  }
}
