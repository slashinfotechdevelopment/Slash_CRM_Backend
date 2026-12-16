import { BadRequestException, Injectable, StreamableFile } from '@nestjs/common';
import { quoteSpreadsheetCsvCell, quoteSpreadsheetCsvDecimal } from '../../../common/utils/spreadsheet-csv.util';
import { CommercialPdfService } from '../../commercial-documents/services/commercial-pdf.service';
import { builtIn } from '../../commercial-documents/utils/document-template-config.util';
import { pdfFile } from '../../commercial-documents/services/issued-documents.service';
import type { Actor } from '../../settings/services/settings-store.service';
import { invoiceWorkbook } from '../utils/billing-invoice-workbook.util';
import { BillingReadsService } from './billing-reads.service';

export const registerHeadings = ['Number', 'Document', 'Client', 'Issued at UTC', 'INR total', 'GST'];
const kindLabel = (kind: string, taxEffect?: string) =>
  taxEffect === 'COMMERCIAL_ONLY' ? 'Commercial Credit Note' : kind.toLowerCase().replace(/_/g, ' ');

@Injectable()
export class BillingReportExportsService {
  constructor(private readonly reads: BillingReadsService, private readonly pdf: CommercialPdfService) {}

  async csv(actor: Actor, query: unknown) {
    const { result, rows } = await this.data(actor, query);
    const total = ['', 'Net invoiced', '', '', result.net, ''];
    return new StreamableFile(Buffer.from('\uFEFF' + [registerHeadings, ...rows, total]
      .map(row => row.map((cell, index) =>
        (index === 4 || index === 5 ? quoteSpreadsheetCsvDecimal : quoteSpreadsheetCsvCell)(cell)).join(',')).join('\r\n')), {
      type: 'text/csv; charset=utf-8', disposition: 'attachment; filename="billing-register.csv"',
    });
  }

  async spreadsheet(actor: Actor, query: unknown) {
    const { result, rows } = await this.data(actor, query);
    if (rows.length > 25000) throw new BadRequestException('Narrow the spreadsheet filters to 25,000 documents or fewer.');
    return new StreamableFile(invoiceWorkbook([registerHeadings, ...rows, ['', 'Net invoiced', '', '', result.net, '']]), {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: 'attachment; filename="billing-register.xlsx"',
    });
  }

  async print(actor: Actor, query: unknown) {
    const { result, rows } = await this.data(actor, query);
    if (rows.length > 1000) throw new BadRequestException('Narrow the PDF report filters to 1,000 documents or fewer.');
    const view = { subject: 'Billing register', documentLabel: 'Billing report', currency: 'INR',
      sections: [
        { type: 'paragraph', text: 'Gross invoiced INR ' + result.gross + '\nCredits INR ' + result.credits +
          '\nDebits INR ' + result.debits + '\nNet invoiced INR ' + result.net },
        { type: 'table', rows: [registerHeadings, ...rows] },
      ] };
    const layout = { ...builtIn('CORPORATE'), orientation: 'landscape' };
    return pdfFile(await this.pdf.render('PROPOSAL', view, layout, false, null), 'billing-register');
  }

  private async data(actor: Actor, query: unknown) {
    const result = await this.reads.register(actor, query, true);
    return { result, rows: result.items.map(row => [
      row.number ?? '', kindLabel(row.kind, row.taxEffect), row.client.displayName, row.issuedAt?.toISOString() ?? '', row.total, row.tax,
    ]) };
  }
}
