import { ConflictException, Injectable } from '@nestjs/common';
import { DocumentResetPolicy, NumberedDocumentType, DocumentYearFormat } from '../../../../generated/prisma/enums';
import { bad, checkVersion, choice, dateOnly, integer, object, requiredText } from '../../utils/settings-input.util';
import { SettingsStoreService, type Actor, type Tx } from '../../services/settings-store.service';
import { documentPermissions } from '../constants/document-permissions.constants';

const types = Object.values(NumberedDocumentType);
const samplePrefixes: Record<NumberedDocumentType, string> = {
  BILL_OF_SUPPLY: 'BOS', PROFORMA_INVOICE: 'PI', ADVANCE_REQUEST: 'AR', DEBIT_NOTE: 'DN',
  QUOTATION: 'QT', PROPOSAL: 'PRO', PROJECT: 'PRJ', INVOICE: 'INV', PAYMENT_RECEIPT: 'PAY', RECEIPT_VOUCHER: 'RV', REFUND_VOUCHER: 'RFV', CREDIT_NOTE: 'CN', CHANGE_ORDER: 'CO', TICKET: 'TKT',
};
const counterPrefixes: Record<NumberedDocumentType, string> = {
  BILL_OF_SUPPLY: 'DOC-BS', PROFORMA_INVOICE: 'DOC-PI', ADVANCE_REQUEST: 'DOC-AR', DEBIT_NOTE: 'DOC-DN',
  QUOTATION: 'DOC-QT', PROPOSAL: 'DOC-PR', PROJECT: 'DOC-PJ', INVOICE: 'DOC-IV', PAYMENT_RECEIPT: 'DOC-PY', RECEIPT_VOUCHER: 'DOC-RV', REFUND_VOUCHER: 'DOC-RF', CREDIT_NOTE: 'DOC-CN', CHANGE_ORDER: 'DOC-CO', TICKET: 'DOC-TK',
};
const numberFields = ['prefix', 'separator', 'padding', 'yearFormat', 'resetPolicy'] as const;
const maximum = 2147483647;
const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata',
  year: 'numeric', month: '2-digit', day: '2-digit' });
export const documentType = (input: unknown) => choice(input, types, 'document type');

function example(type: NumberedDocumentType) {
  return { documentType: type, prefix: samplePrefixes[type], separator: '/', padding: 4,
    yearFormat: DocumentYearFormat.SHORT_RANGE, resetPolicy: DocumentResetPolicy.FINANCIAL_YEAR,
    fiscalMonth: null as number | null, fiscalDay: null as number | null, version: 0 };
}

function describe(policy: Omit<ReturnType<typeof example>, 'yearFormat' | 'resetPolicy'> &
    { yearFormat: DocumentYearFormat; resetPolicy: DocumentResetPolicy }) {
  const { documentType, prefix, separator, padding, yearFormat, resetPolicy, fiscalMonth, fiscalDay, version } = policy;
  return { documentType, prefix, separator, padding, yearFormat, resetPolicy, fiscalMonth, fiscalDay, version, configured: version > 0 };
}
type Numbering = ReturnType<typeof describe>;

export function previewDay(value: unknown) {
  if (value === undefined) return businessDate.format(new Date());
  const day = dateOnly(value, 'preview date').toISOString().slice(0, 10);
  if (day.slice(0, 4) < '1001' || day.slice(0, 4) > '9998') bad('preview year');
  return day;
}

function fiscalYear(day: string, month: number, date: number) {
  const [year, m, d] = day.split('-').map(Number);
  return m < month || (m === month && d < date) ? year - 1 : year;
}

function render(policy: Numbering, basis: { year: number; endYear: number }, sequence: number) {
  const { prefix, separator, padding, yearFormat } = policy;
  const tail = String(sequence).padStart(padding, '0');
  if (yearFormat === 'NONE') return [prefix, tail].join(separator);
  const { year, endYear } = basis;
  const yearText = yearFormat === 'START_YEAR' || year === endYear ? String(year) :
    `${year}-${yearFormat === 'SHORT_RANGE' ? String(endYear).slice(-2) : endYear}`;
  return [prefix, yearText, tail].join(separator);
}

@Injectable()
export class DocumentNumberingService {
  constructor(private readonly store: SettingsStoreService) {}

  list(actor: Actor) {
    return this.store.read(actor, documentPermissions.view, async tx => {
      const records = await tx.organizationDocumentNumbering.findMany();
      return types.map(type => describe(records.find(row => row.documentType === type) ?? example(type)));
    });
  }

  save(actor: Actor, type: NumberedDocumentType, input: unknown) {
    const body = object(input, ['version', ...numberFields]);
    const prefix = requiredText(body.prefix, 'prefix', 12, /^[A-Za-z][A-Za-z0-9]{0,11}$/).toUpperCase();
    const separator = choice(body.separator, ['/', '-', '.'], 'separator');
    const padding = integer(body.padding, 'padding', 1, 10);
    const yearFormat = choice(body.yearFormat, Object.values(DocumentYearFormat), 'financial year format');
    const resetPolicy = choice(body.resetPolicy, Object.values(DocumentResetPolicy), 'reset policy');
    if (resetPolicy === 'FINANCIAL_YEAR' && yearFormat === 'NONE') bad('financial year format for a yearly reset');
    return this.store.write(actor, documentPermissions.manage, async tx => {
      const current = await tx.organizationDocumentNumbering.findUnique({ where: { documentType: type } });
      checkVersion(body.version, current?.version ?? 0);
      if (current?.fiscalMonth && current.resetPolicy !== resetPolicy)
        throw new ConflictException('The reset policy is fixed after the first allocation.');
      const claimed = await tx.organizationDocumentNumber.findFirst({ where: { prefix, documentType: { not: type } }, select: { number: true } });
      if (claimed) throw new ConflictException('Another document type has issued numbers with this prefix.');
      const data = { prefix, separator, padding, yearFormat, resetPolicy, version: (current?.version ?? 0) + 1 };
      const saved = await tx.organizationDocumentNumbering.upsert({ where: { documentType: type },
        create: { documentType: type, ...data }, update: data });
      await this.store.audit(tx, actor, 'DOCUMENT_NUMBERING', type, current ? 'UPDATE' : 'CREATE',
        { fields: [...numberFields], version: saved.version });
      return describe(saved);
    });
  }

  private async context(tx: Tx, policy: Numbering, day: string) {
    const finance = policy.fiscalMonth ? null : await tx.organizationFinanceSettings.findUnique({ where: { profileId: 1 },
      select: { fiscalMonth: true, fiscalDay: true } });
    const month = policy.fiscalMonth ?? finance?.fiscalMonth ?? 4;
    const date = policy.fiscalDay ?? finance?.fiscalDay ?? 1;
    const year = fiscalYear(day, month, date);
    const counter = counterPrefixes[policy.documentType] + (policy.resetPolicy === 'FINANCIAL_YEAR' ? String(year) : '');
    const previous = await tx.businessCodeSequence.findUnique({ where: { prefix: counter } });
    if ((previous?.lastNumber ?? 0) >= maximum) throw new ConflictException('The document number sequence is exhausted.');
    const endYear = month === 1 && date === 1 ? year : year + 1;
    return { year, endYear, counter, month, date, next: (previous?.lastNumber ?? 0) + 1 };
  }

  async preview(tx: Tx, type: NumberedDocumentType, day: string) {
    const row = await tx.organizationDocumentNumbering.findUnique({ where: { documentType: type } });
    const policy = describe(row ?? example(type));
    const basis = await this.context(tx, policy, day);
    return { number: render(policy, basis, basis.next), configured: policy.configured, businessDate: day };
  }

  // Call inside the future issuing document's transaction. No route allocates a number.
  async allocate(tx: Tx, type: NumberedDocumentType, issuanceKey: string, at: Date) {
    const key = requiredText(issuanceKey, 'issuance key', 64, /^[a-z0-9_-]+$/);
    if (!(at instanceof Date) || !Number.isFinite(at.getTime())) bad('issuance instant');
    const day = previewDay(businessDate.format(at));
    await this.store.lockInstallation(tx);
    const existing = await tx.organizationDocumentNumber.findUnique({ where: { documentType_issuanceKey: { documentType: type, issuanceKey: key } } });
    if (existing) return existing;
    const row = await tx.organizationDocumentNumbering.findUnique({ where: { documentType: type } });
    if (!row) throw new ConflictException('Configure this document numbering policy before issuing.');
    const policy = describe(row);
    const basis = await this.context(tx, policy, day);
    const { counter, month, date, next } = basis;
    if (!row.fiscalMonth) await tx.organizationDocumentNumbering.update({ where: { documentType: type },
      data: { fiscalMonth: month, fiscalDay: date } });
    await tx.$executeRaw`INSERT INTO business_code_sequences (prefix, last_number) VALUES (${counter}, ${next})
      ON DUPLICATE KEY UPDATE last_number = last_number + 1`;
    const { lastNumber } = await tx.businessCodeSequence.findUniqueOrThrow({ where: { prefix: counter } });
    return tx.organizationDocumentNumber.create({ data: { documentType: type, issuanceKey: key,
      number: render(policy, basis, lastNumber), prefix: policy.prefix, counterKey: counter, sequence: lastNumber,
      policyVersion: policy.version, issuedAt: at } });
  }
}
