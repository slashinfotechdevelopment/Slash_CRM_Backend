import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { BankDirection } from '../../../generated/prisma/enums';
import { dateOnly } from '../../settings/utils/settings-input.util';
import { D, fixed, money } from './payment-values.util';

export type ParsedStatementRow = {
  rowIndex: number;
  txDate: Date;
  txDateStr: string;
  direction: BankDirection;
  amount: string;
  reference: string | null;
  description: string;
  fingerprint: string;
};

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 2000;
const MONTH_MAP: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };

export function sanitizeCsvText(raw: string): string {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function normalizeBankDate(raw: unknown): { date: Date; iso: string } {
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { date: dateOnly(s, 'statement date'), iso: s };
  let m = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (m) {
    const iso = `${m[3]}-${m[2]}-${m[1]}`;
    return { date: dateOnly(iso, 'statement date'), iso };
  }
  m = s.match(/^(\d{2})[-\s]([A-Za-z]{3})[-\s](\d{4})$/);
  if (m && MONTH_MAP[m[2].toLowerCase()]) {
    const iso = `${m[3]}-${MONTH_MAP[m[2].toLowerCase()]}-${m[1]}`;
    return { date: dateOnly(iso, 'statement date'), iso };
  }
  if (/^\d{5}$/.test(s)) {
    const ms = (Number(s) - 25569) * 86400_000;
    const iso = new Date(ms).toISOString().slice(0, 10);
    return { date: dateOnly(iso, 'excel serial date'), iso };
  }
  throw new BadRequestException(`Invalid bank statement transaction date "${s.slice(0, 20)}".`);
}

function parseCsvMatrix(buf: Buffer): string[][] {
  const text = buf.toString('utf8').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r' && text[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
    else if (ch === '\n' || ch === '\r') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
    if (rows.length > MAX_ROWS + 10) throw new BadRequestException('CSV exceeds maximum 2,000 rows.');
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim().length > 0));
}

function unzipEntries(buf: Buffer): Map<string, Buffer> {
  if (buf.subarray(0, 2).toString('binary') !== 'PK') throw new BadRequestException('Invalid XLSX archive.');
  const eocdOffset = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocdOffset < 0) throw new BadRequestException('Corrupted XLSX zip directory.');
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  if (totalEntries > 64) throw new BadRequestException('XLSX archive exceeds entry safety limit.');
  let offset = buf.readUInt32LE(eocdOffset + 16);
  const out = new Map<string, Buffer>();
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) throw new BadRequestException('Corrupted XLSX central directory.');
    const method = buf.readUInt16LE(offset + 10);
    const compSize = buf.readUInt32LE(offset + 20);
    const uncompSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    offset += 46 + nameLen + extraLen + commentLen;

    totalUncompressed += uncompSize;
    if (totalUncompressed > 20 * 1024 * 1024) throw new BadRequestException('XLSX uncompressed content exceeds 20 MB limit.');
    if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new BadRequestException('Corrupted XLSX file entry.');
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);
    const content = method === 0 ? Buffer.from(raw) : method === 8 ? inflateRawSync(raw) : null;
    if (!content) throw new BadRequestException('Unsupported XLSX compression method.');
    const xmlCheck = name.endsWith('.xml') ? content.toString('utf8') : '';
    if (xmlCheck && (/<!DOCTYPE|<!ENTITY/i.test(xmlCheck))) throw new BadRequestException('Disallowed XML entity declaration in XLSX.');
    out.set(name, content);
  }
  return out;
}

function unescapeXml(s: string) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

function colIndexFromRef(ref: string): number {
  const letters = ref.replace(/\d+$/, '');
  let idx = 0;
  for (let i = 0; i < letters.length; i++) idx = idx * 26 + (letters.charCodeAt(i) - 64);
  return Math.max(0, idx - 1);
}

function parseXlsxMatrix(buf: Buffer): string[][] {
  const files = unzipEntries(buf);
  const sharedBuf = files.get('xl/sharedStrings.xml');
  const shared: string[] = [];
  if (sharedBuf) {
    const xml = sharedBuf.toString('utf8');
    for (const si of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      const parts = [...si[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => unescapeXml(m[1]));
      shared.push(parts.join(''));
    }
  }
  const sheetBuf = files.get('xl/worksheets/sheet1.xml');
  if (!sheetBuf) throw new BadRequestException('XLSX workbook is missing xl/worksheets/sheet1.xml.');
  const sXml = sheetBuf.toString('utf8');
  const matrix: string[][] = [];
  for (const rowMatch of sXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const cMatch of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cMatch[1], inner = cMatch[2];
      const refM = attrs.match(/\br="([A-Z]+\d+)"/);
      const typeM = attrs.match(/\bt="([^"]+)"/);
      const col = refM ? colIndexFromRef(refM[1]) : cells.length;
      while (cells.length <= col) cells.push('');
      let val = '';
      if (typeM?.[1] === 'inlineStr') {
        val = [...inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => unescapeXml(m[1])).join('');
      } else {
        const vM = inner.match(/<v>([\s\S]*?)<\/v>/);
        const rawV = vM ? unescapeXml(vM[1]) : '';
        val = typeM?.[1] === 's' ? (shared[Number(rawV)] ?? '') : rawV;
      }
      cells[col] = val;
    }
    if (cells.some(c => c.trim().length > 0)) matrix.push(cells);
    if (matrix.length > MAX_ROWS + 10) throw new BadRequestException('XLSX exceeds maximum 2,000 rows.');
  }
  return matrix;
}

export function parseBankStatementBuffer(
  bankAccountId: string,
  filename: string,
  buffer: Buffer,
  columnMap?: Record<string, string>,
): { format: 'CSV' | 'XLSX'; fileSha256: string; mapping: Record<string, string>; rows: ParsedStatementRow[] } {
  if (!buffer.length || buffer.length > MAX_BYTES) throw new BadRequestException('Statement file must be between 1 byte and 5 MB.');
  const ext = filename.toLowerCase().endsWith('.xlsx') ? 'XLSX' : filename.toLowerCase().endsWith('.csv') ? 'CSV' : null;
  if (!ext) throw new BadRequestException('Upload a .csv or .xlsx bank statement file.');

  const matrix = ext === 'CSV' ? parseCsvMatrix(buffer) : parseXlsxMatrix(buffer);
  if (matrix.length < 2) throw new BadRequestException('Statement file must contain a header row and at least one transaction row.');
  if (matrix.length - 1 > MAX_ROWS) throw new BadRequestException('Statement exceeds 2,000 row limit.');

  const headers = matrix[0].map(h => h.trim().toLowerCase());
  const findCol = (custom: string | undefined, aliases: string[]) => {
    if (custom && headers.includes(custom.trim().toLowerCase())) return headers.indexOf(custom.trim().toLowerCase());
    return headers.findIndex(h => aliases.some(a => h === a || h.includes(a)));
  };

  const cDate = findCol(columnMap?.date, ['txdate', 'txn date', 'transaction date', 'value date', 'date']);
  const cDesc = findCol(columnMap?.description, ['description', 'narration', 'particulars', 'details', 'remarks']);
  const cRef = findCol(columnMap?.reference, ['reference', 'utr', 'ref no', 'cheque', 'chq', 'tran id']);
  const cCredit = findCol(columnMap?.credit, ['credit', 'deposit', 'cr amount', 'credit amount']);
  const cDebit = findCol(columnMap?.debit, ['debit', 'withdrawal', 'dr amount', 'debit amount']);
  const cAmount = findCol(columnMap?.amount, ['amount']);
  const cType = findCol(columnMap?.type, ['type', 'dr/cr', 'drcr', 'direction']);

  if (cDate < 0 || cDesc < 0 || (cCredit < 0 && cDebit < 0 && cAmount < 0)) {
    throw new BadRequestException('Could not detect required bank statement columns (Date, Description, Credit/Debit or Amount).');
  }

  const rows: ParsedStatementRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const r = matrix[i];
    const { date, iso } = normalizeBankDate(r[cDate]);
    const description = sanitizeCsvText(r[cDesc] ?? '').slice(0, 480) || 'Bank transaction';
    const refRaw = cRef >= 0 ? sanitizeCsvText(r[cRef] ?? '').slice(0, 175) : '';
    const reference = refRaw || null;

    let direction: BankDirection;
    let amtDecimal: ReturnType<typeof D>;
    if (cCredit >= 0 || cDebit >= 0) {
      const crStr = cCredit >= 0 ? String(r[cCredit] ?? '').replace(/,/g, '').trim() : '';
      const drStr = cDebit >= 0 ? String(r[cDebit] ?? '').replace(/,/g, '').trim() : '';
      const cr = crStr && D(crStr).gt(0) ? money(crStr, 'credit amount') : D();
      const dr = drStr && D(drStr).gt(0) ? money(drStr, 'debit amount') : D();
      if ((cr.gt(0) && dr.gt(0)) || (cr.eq(0) && dr.eq(0))) {
        throw new BadRequestException(`Row ${i + 1} must specify a single positive Credit or Debit amount.`);
      }
      direction = cr.gt(0) ? BankDirection.CREDIT : BankDirection.DEBIT;
      amtDecimal = cr.gt(0) ? cr : dr;
    } else {
      const aStr = String(r[cAmount] ?? '').replace(/,/g, '').trim();
      amtDecimal = money(aStr, 'transaction amount');
      const tVal = cType >= 0 ? String(r[cType] ?? '').trim().toUpperCase() : 'CREDIT';
      direction = ['DR', 'DEBIT', 'WITHDRAWAL'].includes(tVal) ? BankDirection.DEBIT : BankDirection.CREDIT;
    }

    const amount = fixed(amtDecimal);
    const fingerprint = createHash('sha256')
      .update(`${bankAccountId}|${iso}|${direction}|${amount}|${description}|${reference ?? ''}`)
      .digest('hex');
    rows.push({ rowIndex: i, txDate: date, txDateStr: iso, direction, amount, reference, description, fingerprint });
  }

  return {
    format: ext,
    fileSha256: createHash('sha256').update(buffer).digest('hex'),
    mapping: { date: headers[cDate], description: headers[cDesc], credit: headers[cCredit] ?? '', debit: headers[cDebit] ?? '', reference: headers[cRef] ?? '' },
    rows,
  };
}
