import { ConflictException, Injectable } from '@nestjs/common';
import { DocumentAdvanceMode, DocumentPreferenceKind, DocumentTaxDisplay } from '../../../../generated/prisma/enums';
import type { OrganizationDocumentPreference } from '../../../../generated/prisma/client';
import { bad, checkVersion, choice, decimal, idText, integer, nullableText, object } from '../../utils/settings-input.util';
import { SettingsStoreService, type Actor, type Tx } from '../../services/settings-store.service';
import { documentPermissions } from '../constants/document-permissions.constants';

const common = ['paymentTermsId', 'terms', 'footer', 'showBranding', 'signatory'] as const;
const quoteFields = [...common, 'validityDays', 'advanceMode', 'advanceValue'] as const;
const invoiceFields = [...common, 'bankAccountId', 'taxDisplay'] as const;
const termsFields = { id: true, code: true, name: true, dueDays: true, description: true } as const;
const bankFields = { id: true, bank: true, accountLastFour: true } as const;
const mask = ({ id, bank, accountLastFour }: { id: string; bank: string; accountLastFour: string }) =>
  ({ id, bank, accountMask: '••••' + accountLastFour });
export const preferenceKind = (value: unknown) => choice(value, Object.values(DocumentPreferenceKind), 'preference kind');

function view(kind: DocumentPreferenceKind, row?: OrganizationDocumentPreference | null) {
  const quote = kind === 'QUOTATION';
  return { kind, version: row?.version ?? 0, paymentTermsId: row?.paymentTermsId ?? null, terms: row?.terms ?? null,
    footer: row?.footer ?? null, showBranding: row?.showBranding ?? true, signatory: row?.signatory ?? null,
    validityDays: quote ? row?.validityDays ?? 30 : null, advanceMode: quote ? row?.advanceMode ?? 'INHERIT' : null,
    advanceValue: row?.advanceValue?.toFixed(2) ?? null, bankAccountId: row?.bankAccountId ?? null,
    taxDisplay: quote ? null : row?.taxDisplay ?? 'SUMMARY' };
}

@Injectable()
export class DocumentPreferencesService {
  constructor(private readonly store: SettingsStoreService) {}

  read(actor: Actor, kind: DocumentPreferenceKind) {
    return this.store.read(actor, documentPermissions.view, async tx => view(kind,
      await tx.organizationDocumentPreference.findUnique({ where: { kind } })));
  }

  options(actor: Actor) {
    return this.store.read(actor, documentPermissions.view, async tx => {
      const [terms, banks] = await Promise.all([
        tx.paymentTerms.findMany({ where: { status: 'ACTIVE' }, select: termsFields, orderBy: { name: 'asc' } }),
        tx.organizationBankAccount.findMany({ where: { status: 'ACTIVE' }, select: bankFields, orderBy: { bank: 'asc' } }),
      ]);
      return { terms, banks: banks.map(mask) };
    });
  }

  save(actor: Actor, kind: DocumentPreferenceKind, input: unknown) {
    const quote = kind === 'QUOTATION';
    const fields = quote ? quoteFields : invoiceFields;
    const body = object(input, ['version', ...fields]);
    return this.store.write(actor, documentPermissions.manage, async tx => {
      const row = await tx.organizationDocumentPreference.findUnique({ where: { kind } });
      const current = view(kind, row);
      checkVersion(body.version, current.version);
      const reference = (value: unknown, prior: string | null) => value === undefined ? prior : value === null ? null : idText(value);
      const paymentTermsId = reference(body.paymentTermsId, current.paymentTermsId);
      const bankAccountId = reference(body.bankAccountId, current.bankAccountId);
      if (body.paymentTermsId !== undefined && paymentTermsId && !await this.terms(tx, paymentTermsId))
        throw new ConflictException('Choose active payment terms.');
      if (body.bankAccountId !== undefined && bankAccountId && !await this.bank(tx, bankAccountId))
        throw new ConflictException('Choose an active bank account.');
      const validityDays = quote ? body.validityDays === undefined ? current.validityDays : integer(body.validityDays, 'validity days', 1, 365) : null;
      const advanceMode = quote ? body.advanceMode === undefined ? current.advanceMode :
        choice(body.advanceMode, Object.values(DocumentAdvanceMode), 'advance preference') : null;
      const useAmount = advanceMode === 'FIXED' || advanceMode === 'PERCENT';
      if (!useAmount && body.advanceValue != null) bad('advance value');
      const advanceValue = useAmount ? decimal(body.advanceValue === undefined ? current.advanceValue : body.advanceValue,
        'advance value', 2, advanceMode === 'PERCENT' ? '100' : '99999999999999.99') : null;
      if (advanceValue?.isZero()) bad('advance value');
      const showBranding = body.showBranding ?? current.showBranding;
      if (typeof showBranding !== 'boolean' || body.showBranding === null) bad('branding preference');
      const taxDisplay = quote ? null : body.taxDisplay === undefined ? current.taxDisplay :
        choice(body.taxDisplay, Object.values(DocumentTaxDisplay), 'tax display');
      const data = { paymentTermsId, bankAccountId, validityDays, advanceMode, advanceValue, showBranding, taxDisplay,
        terms: nullableText(body.terms, 'terms', 12000), footer: nullableText(body.footer, 'footer', 4000),
        signatory: nullableText(body.signatory, 'authorized signatory', 120), version: current.version + 1 };
      const saved = await tx.organizationDocumentPreference.upsert({ where: { kind }, create: { kind, ...data }, update: data });
      await this.store.audit(tx, actor, 'DOCUMENT_PREFERENCE', kind, row ? 'UPDATE' : 'CREATE',
        { version: saved.version, fields: fields.filter(field => Object.hasOwn(body, field)) });
      return view(kind, saved);
    });
  }

  private terms(tx: Tx, id: string) {
    return tx.paymentTerms.findFirst({ where: { id, status: 'ACTIVE' }, select: termsFields });
  }

  private bank(tx: Tx, id: string) {
    return tx.organizationBankAccount.findFirst({ where: { id, status: 'ACTIVE' }, select: bankFields });
  }

  async resolve(tx: Tx, kind: DocumentPreferenceKind) {
    const row = await tx.organizationDocumentPreference.findUnique({ where: { kind } });
    const draft = view(kind, row);
    const finance = await tx.organizationFinanceSettings.findUnique({ where: { profileId: 1 }, select: {
      currency: true, defaultTermsId: true, defaultBankId: true, advanceMode: true, advanceValue: true,
    } });
    const termsId = draft.paymentTermsId ?? finance?.defaultTermsId;
    const bankId = kind === 'INVOICE' ? draft.bankAccountId ?? finance?.defaultBankId : null;
    const [paymentTerms, bank] = await Promise.all([termsId ? this.terms(tx, termsId) : null, bankId ? this.bank(tx, bankId) : null]);
    return { ...draft, currency: finance?.currency ?? 'INR', paymentTerms, bank: bank ? mask(bank) : null,
      paymentTermsUnavailable: Boolean(termsId && !paymentTerms), bankUnavailable: Boolean(bankId && !bank),
      advanceMode: draft.advanceMode === 'INHERIT' ? finance?.advanceMode ?? 'NONE' : draft.advanceMode,
      advanceValue: draft.advanceMode === 'INHERIT' ? finance?.advanceValue?.toFixed(2) ?? null : draft.advanceValue };
  }
}
