import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { OrganizationBankAccount, OrganizationFinanceSettings } from '../../../generated/prisma/client';
import { bad, checkVersion, choice, codeText, decimal, idText, integer, nullableText, object, pageNumbers, requiredText } from '../utils/settings-input.util';
import { settingsPermissions as p } from '../constants/settings-permissions.constants';
import { SettingsSecretsService } from './settings-secrets.service';
import { SettingsStoreService, type Actor } from './settings-store.service';

const financeDefault = {
  version: 0, currency: 'INR', fiscalMonth: 4, fiscalDay: 1,
  defaultBankId: null, defaultTermsId: null, advanceMode: 'NONE', advanceValue: null,
};
const currencies = new Set(Intl.supportedValuesOf('currency'));
function financeResponse(row: Pick<OrganizationFinanceSettings, keyof typeof financeDefault>) {
  const { version, currency, fiscalMonth, fiscalDay, defaultBankId, defaultTermsId, advanceMode } = row;
  return { version, currency, fiscalMonth, fiscalDay, defaultBankId, defaultTermsId, advanceMode,
    advanceValue: row.advanceValue?.toFixed(2) ?? null, moneyScale: 2, rounding: 'HALF_UP', rateScale: 4 };
}
const bankView = (row: OrganizationBankAccount) => ({
  id: row.id, version: row.version, holder: row.holder, bank: row.bank, branch: row.branch, ifsc: row.ifsc,
  accountMask: '••••' + row.accountLastFour, upiConfigured: Boolean(row.upiSecret), status: row.status,
});

@Injectable()
export class FinanceSettingsService {
  constructor(private readonly store: SettingsStoreService, private readonly secrets: SettingsSecretsService) {}

  finance(actor: Actor) {
    return this.store.read(actor, p.financeView, async tx =>
      financeResponse(await tx.organizationFinanceSettings.findUnique({ where: { profileId: 1 } }) ?? financeDefault));
  }

  updateFinance(actor: Actor, input: unknown) {
    const fields = ['currency', 'fiscalMonth', 'fiscalDay', 'defaultBankId', 'defaultTermsId', 'advanceMode', 'advanceValue'];
    const body = object(input, ['version', ...fields]);
    return this.store.write(actor, p.financeUpdate, async tx => {
      const current = await tx.organizationFinanceSettings.findUnique({ where: { profileId: 1 } }) ?? financeDefault;
      checkVersion(body.version, current.version);
      const currency = body.currency === undefined ? current.currency : requiredText(body.currency, 'currency', 3).toUpperCase();
      if (!currencies.has(currency)) bad('currency');
      const fiscalMonth = body.fiscalMonth === undefined ? current.fiscalMonth : integer(body.fiscalMonth, 'fiscal month', 1, 12);
      const fiscalDay = body.fiscalDay === undefined ? current.fiscalDay : integer(body.fiscalDay, 'fiscal day', 1, 31);
      if (fiscalDay > new Date(Date.UTC(2001, fiscalMonth, 0)).getUTCDate()) bad('fiscal day');
      const defaultBankId = body.defaultBankId === undefined ? current.defaultBankId :
        body.defaultBankId === null ? null : idText(body.defaultBankId);
      const defaultTermsId = body.defaultTermsId === undefined ? current.defaultTermsId :
        body.defaultTermsId === null ? null : idText(body.defaultTermsId);
      if (defaultBankId !== current.defaultBankId) {
        await this.store.allow(tx, actor, p.bankManage);
        if (defaultBankId && !await tx.organizationBankAccount.findFirst({ where: { id: defaultBankId, status: 'ACTIVE' } }))
          throw new ConflictException('Choose an active bank account.');
      }
      if (defaultTermsId !== current.defaultTermsId) {
        await this.store.allow(tx, actor, p.paymentManage);
        if (defaultTermsId && !await tx.paymentTerms.findFirst({ where: { id: defaultTermsId, status: 'ACTIVE' } }))
          throw new ConflictException('Choose active payment terms.');
      }
      const advanceMode = body.advanceMode === undefined ? current.advanceMode :
        choice(body.advanceMode, ['NONE', 'FIXED', 'PERCENT'], 'advance preference');
      if (advanceMode === 'FIXED' && currency !== current.currency && body.advanceValue === undefined) bad('advance value for new currency');
      if (advanceMode === 'NONE' && body.advanceValue != null) bad('advance preference');
      const supplied = body.advanceValue === undefined ? current.advanceValue?.toString() : body.advanceValue;
      const advanceValue = advanceMode === 'NONE' ? null : decimal(supplied, 'advance value', 2,
        advanceMode === 'PERCENT' ? '100' : '99999999999999.99');
      if (advanceValue?.isZero()) bad('advance value');
      const data = { version: current.version + 1, currency, fiscalMonth, fiscalDay, defaultBankId, defaultTermsId,
        advanceMode, advanceValue };
      const row = await tx.organizationFinanceSettings.upsert({ where: { profileId: 1 }, create: data, update: data });
      await this.store.audit(tx, actor, 'ORGANIZATION_FINANCE', '1', 'UPDATE', {
        version: row.version, fields: fields.filter(field => Object.hasOwn(body, field)),
      });
      return financeResponse(row);
    });
  }

  banks(actor: Actor, page: unknown, limit: unknown) {
    const { skip, size, page: current } = pageNumbers(page, limit);
    return this.store.read(actor, p.bankView, async tx => ({
      items: (await tx.organizationBankAccount.findMany({ skip, take: size, orderBy: { id: 'asc' } })).map(bankView),
      total: await tx.organizationBankAccount.count(), page: current, limit: size,
    }));
  }

  bank(actor: Actor, id: string) {
    return this.store.read(actor, p.bankView, async tx => {
      const row = await tx.organizationBankAccount.findUnique({ where: { id: idText(id) } });
      if (!row) throw new NotFoundException('Bank account not found.');
      return bankView(row);
    });
  }

  saveBank(actor: Actor, input: unknown, id?: string) {
    const fields = ['holder', 'bank', 'branch', 'ifsc', 'accountNumber', 'upi', 'status'];
    const body = object(input, id ? ['version', ...fields] : fields);
    return this.store.write(actor, p.bankManage, async tx => {
      const row = id ? await tx.organizationBankAccount.findUnique({ where: { id: idText(id) } }) : null;
      if (id && !row) throw new NotFoundException('Bank account not found.');
      if (row) checkVersion(body.version, row.version);
      const nextStatus = body.status === undefined ? row?.status ?? 'ACTIVE' : choice(body.status, ['ACTIVE', 'INACTIVE'], 'bank status');
      if (row && nextStatus === 'INACTIVE' &&
          await tx.organizationFinanceSettings.findFirst({ where: { defaultBankId: row.id } }))
        throw new ConflictException('Replace or clear the default bank account before deactivation.');
      const accountId = row?.id ?? randomBytes(15).toString('hex');
      const account = body.accountNumber === undefined && row ? undefined :
        requiredText(body.accountNumber, 'account number', 34, /^\d{6,34}$/);
      const upi = nullableText(body.upi, 'UPI identifier', 100, /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+$/);
      const data = {
        holder: requiredText(body.holder === undefined ? row?.holder : body.holder, 'account holder', 120),
        bank: requiredText(body.bank === undefined ? row?.bank : body.bank, 'bank name', 120),
        branch: requiredText(body.branch === undefined ? row?.branch : body.branch, 'bank branch', 120),
        ifsc: requiredText(body.ifsc === undefined ? row?.ifsc : body.ifsc, 'IFSC', 11, /^[A-Za-z]{4}0[A-Za-z0-9]{6}$/).toUpperCase(),
        accountSecret: account === undefined ? row!.accountSecret : this.secrets.seal(account, 'bank:' + accountId + ':account'),
        accountLastFour: account?.slice(-4) ?? row!.accountLastFour,
        upiSecret: upi === undefined ? row?.upiSecret : upi === null ? null : this.secrets.seal(upi, 'bank:' + accountId + ':upi'),
        version: (row?.version ?? 0) + 1,
        status: nextStatus,
      };
      const saved = row ? await tx.organizationBankAccount.update({ where: { id: accountId }, data }) :
        await tx.organizationBankAccount.create({ data: { id: accountId, ...data } });
      await this.store.audit(tx, actor, 'BANK_ACCOUNT', saved.id, row ? 'UPDATE' : 'CREATE',
        { fields: fields.filter(field => Object.hasOwn(body, field)), version: saved.version, status: saved.status });
      return bankView(saved);
    });
  }

  paymentList(actor: Actor, kind: 'methods' | 'terms', page: unknown, limit: unknown) {
    const { skip, size, page: current } = pageNumbers(page, limit);
    const args = { skip, take: size, orderBy: { code: 'asc' } } as const;
    return this.store.read(actor, p.paymentView, async tx => ({
      items: kind === 'terms' ? await tx.paymentTerms.findMany(args) : await tx.paymentMethod.findMany(args),
      total: kind === 'terms' ? await tx.paymentTerms.count() : await tx.paymentMethod.count(), page: current, limit: size,
    }));
  }

  savePayment(actor: Actor, kind: 'methods' | 'terms', input: unknown, id?: string) {
    const extras = kind === 'terms' ? ['dueDays', 'description'] : ['kind'];
    const fields = ['code', 'name', 'status', ...extras];
    const body = object(input, id ? ['version', ...fields] : fields);
    return this.store.write(actor, p.paymentManage, async tx => {
      const lookup = id ? { where: { id: idText(id) } } : undefined;
      const row = !lookup ? null : kind === 'terms' ? await tx.paymentTerms.findUnique(lookup) : await tx.paymentMethod.findUnique(lookup);
      if (id && !row) throw new NotFoundException('Payment configuration not found.');
      if (row) checkVersion(body.version, row.version);
      const data = {
        code: body.code === undefined && row ? row.code : codeText(body.code),
        name: requiredText(body.name === undefined ? row?.name : body.name, 'payment name', 100),
        status: body.status === undefined ? row?.status ?? 'ACTIVE' : choice(body.status, ['ACTIVE', 'INACTIVE'], 'payment status'),
        version: (row?.version ?? 0) + 1,
      };
      if (row && row.code !== data.code) throw new ConflictException('The payment code is immutable.');
      let result;
      if (kind === 'terms') {
        const current = row && 'dueDays' in row ? row : null;
        if (row && data.status === 'INACTIVE' &&
          await tx.organizationFinanceSettings.findFirst({ where: { defaultTermsId: row.id } }))
          throw new ConflictException('Replace or clear the default payment terms before deactivation.');
        const terms = { ...data, dueDays: integer(body.dueDays === undefined ? current?.dueDays : body.dueDays, 'due days', 0, 365),
          description: nullableText(body.description, 'payment description', 255) };
        result = lookup ? await tx.paymentTerms.update({ ...lookup, data: terms }) : await tx.paymentTerms.create({ data: terms });
      } else {
        const current = row && 'kind' in row ? row : null;
        const method = { ...data, kind: choice(body.kind === undefined ? current?.kind : body.kind,
          ['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'CARD', 'OTHER'], 'payment method kind') };
        result = lookup ? await tx.paymentMethod.update({ ...lookup, data: method }) : await tx.paymentMethod.create({ data: method });
      }
      await this.store.audit(tx, actor, kind === 'terms' ? 'PAYMENT_TERMS' : 'PAYMENT_METHOD', result.id,
        row ? 'UPDATE' : 'CREATE', { fields: fields.filter(field => Object.hasOwn(body, field)), version: data.version });
      return result;
    });
  }
}
