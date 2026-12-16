import { BadRequestException, Injectable, ServiceUnavailableException, StreamableFile } from '@nestjs/common';
import { quoteSpreadsheetCsvCell, quoteSpreadsheetCsvDecimal } from '../../../common/utils/spreadsheet-csv.util';
import { isAbsolute } from 'node:path';
import puppeteer from 'puppeteer-core';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { invoiceWorkbook } from '../../billing/utils/billing-invoice-workbook.util';
import { PaymentAccessService } from './payment-access.service';
import { pp } from '../repositories/payment-audit.repository';
import { PaymentReportsService } from './payment-reports.service';
import { PaymentStatementsService } from './payment-statements.service';

const xmlSafe = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

@Injectable()
export class PaymentExportsService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
    private readonly reports: PaymentReportsService,
    private readonly statements: PaymentStatementsService,
  ) {}

  async exportReport(actor: Actor, kind: string, format: string, query: unknown): Promise<StreamableFile> {
    await this.txs.db.$transaction(tx => this.access.requireGlobal(tx, actor, pp.export));
    const q = { ...(query && typeof query === 'object' ? query as Record<string, unknown> : {}) };
    delete q.format;
    let title = 'Payment Report';
    let headers: string[] = [];
    let rows: string[][] = [];

    if (kind === 'outstanding') {
      const data = await this.reports.outstandingAndAging(actor, q, pp.export);
      title = `Outstanding and overdue payments as of ${data.asOfDate}`;
      headers = ['Invoice #', 'Kind', 'Client', 'Issued On', 'Due On', 'Days Past Due', 'Bucket', 'Net Billable (INR)', 'Paid As Of (INR)', 'Outstanding (INR)'];
      rows = data.items.map(r => [r.number ?? '', r.kind, r.clientName, r.issuedOn, r.dueOn, String(r.daysPastDue), r.bucket, r.netBillable, r.paidAsOf, r.outstandingAsOf]);
    } else if (kind === 'collections') {
      const data = await this.reports.collections(actor, q, pp.export);
      title = data.groupBy === 'GST_ADVANCES' ? 'GST on Customer Advances' : 'Payment Collections';
      if (data.groupBy === 'GST_ADVANCES') {
        headers = ['Group', 'Count', 'Gross (INR)', 'Taxable Value (INR)', 'Advance GST (INR)', 'Adjusted GST (INR)', 'Refunded GST (INR)', 'Remaining GST (INR)'];
        rows = data.breakdown.map(b => [b.label, String(b.count), b.gross, b.taxableValue, b.tax, b.adjustedTax ?? '0.00', b.refundedTax ?? '0.00', b.remainingTax ?? '0.00']);
      } else {
        headers = ['Group', 'Count', 'Gross (INR)', 'Taxable Advance Value (INR)', 'Advance GST (INR)'];
        rows = data.breakdown.map(b => [b.label, String(b.count), b.gross, b.taxableValue, b.tax]);
      }
    } else if (kind === 'statement') {
      const stmt = await this.statements.clientStatement(actor, idText(q.clientId), q, pp.export);
      title = `Customer Account Statement · ${stmt.client.displayName} (${stmt.from} to ${stmt.to})`;
      headers = ['Date', 'Type', 'Reference', 'Debit (INR)', 'Credit (INR)', 'Running Balance (INR)', 'Notes'];
      rows = stmt.entries.map(e => [e.date, e.entryType, e.reference, e.debit, e.credit, e.runningBalance, e.notes ?? '']);
    } else {
      throw new BadRequestException('Unsupported export kind.');
    }

    const fmt = String(format || 'csv').toLowerCase();
    if (fmt === 'csv') return this.buildCsv(title, headers, rows);
    if (fmt === 'xlsx') return this.buildXlsx(title, headers, rows);
    if (fmt === 'pdf') return this.buildPdf(title, headers, rows);
    throw new BadRequestException('Export format must be csv, xlsx, or pdf.');
  }

  private buildCsv(title: string, headers: string[], rows: string[][]): StreamableFile {
    const numeric = headers.map(header => header.endsWith(' (INR)') || header === 'Count' || header === 'Days Past Due');
    const lines = [headers.map(quoteSpreadsheetCsvCell).join(','), ...rows.map(row => row.map((cell, index) =>
      (numeric[index] ? quoteSpreadsheetCsvDecimal : quoteSpreadsheetCsvCell)(cell)).join(','))];
    const buf = Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
    return new StreamableFile(buf, { type: 'text/csv; charset=utf-8', disposition: `attachment; filename="${title.replace(/[^A-Za-z0-9_-]/g, '-')}.csv"` });
  }

  private buildXlsx(title: string, headers: string[], rows: string[][]): StreamableFile {
    const buf = invoiceWorkbook([headers, ...rows], 'Report');
    return new StreamableFile(buf, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename="${title.replace(/[^A-Za-z0-9_-]/g, '-')}.xlsx"`,
    });
  }

  private async buildPdf(title: string, headers: string[], rows: string[][]): Promise<StreamableFile> {
    const exe = process.env.SLASH_PDF_CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '');
    if (!isAbsolute(exe)) throw new ServiceUnavailableException('PDF renderer unavailable.');
    const ths = headers.map(h => `<th>${xmlSafe(h)}</th>`).join('');
    const trs = rows.map(r => `<tr>${r.map(c => `<td>${xmlSafe(c)}</td>`).join('')}</tr>`).join('');
    const html = `<!doctype html><html><head><style>body{font:10pt Arial,sans-serif;padding:12mm}h1{font-size:14pt;margin:0 0 12px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:5px 7px;text-align:left;font-size:8.5pt}th{background:#f1f5f9}</style></head><body><h1>${xmlSafe(title)}</h1><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
    const browser = await puppeteer.launch({ executablePath: exe, headless: true, timeout: 15000, args: ['--no-first-run', '--disable-sync'] });
    try {
      const page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      await page.setContent(html, { timeout: 10000 });
      const pdf = Buffer.from(await page.pdf({ format: 'A4', landscape: true, printBackground: true }));
      return new StreamableFile(pdf, { type: 'application/pdf', disposition: `attachment; filename="${title.replace(/[^A-Za-z0-9_-]/g, '-')}.pdf"` });
    } finally {
      await browser.close().catch(() => undefined);
    }
  }
}
