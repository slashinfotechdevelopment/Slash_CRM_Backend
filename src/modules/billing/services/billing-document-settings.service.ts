import { ConflictException, Injectable } from '@nestjs/common';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { IssuedDocumentsService } from '../../commercial-documents/services/issued-documents.service';
import { SettingsSecretsService } from '../../settings/services/settings-secrets.service';
import type { Tx } from '../../settings/services/settings-store.service';

@Injectable()
export class BillingDocumentSettingsService {
  constructor(private readonly secrets: SettingsSecretsService, private readonly documents: IssuedDocumentsService) {}

  async snapshot(tx: Tx) {
    const [pref, finance] = await Promise.all([
      tx.organizationDocumentPreference.findUnique({ where: { kind: 'INVOICE' },
        select: { version: true, bankAccountId: true, showBranding: true, signatory: true, footer: true } }),
      tx.organizationFinanceSettings.findUnique({ where: { profileId: 1 }, select: { defaultBankId: true, version: true } }),
    ]);
    const id = pref?.bankAccountId ?? finance?.defaultBankId;
    const bank = id ? await tx.organizationBankAccount.findFirst({ where: { id, status: 'ACTIVE' }, select: {
      id: true, version: true, holder: true, bank: true, branch: true, ifsc: true, accountSecret: true,
    } }) : null;
    if (id && !bank) throw new ConflictException('The configured invoice bank account is unavailable.');
    if (bank) this.bankText(bank);
    return { version: pref?.version ?? 0, financeVersion: finance?.version ?? 0,
      signatory: pref?.signatory ?? null, footer: pref?.footer ?? null, bank,
      logo: pref?.showBranding === false ? null : await this.documents.branding(tx) };
  }

  bankText(value: unknown) {
    const bank = record(value), secret = string(bank.accountSecret);
    if (!secret) return '';
    const account = this.secrets.open(secret, 'bank:' + string(bank.id) + ':account');
    if (!/^\d{6,24}$/.test(account)) throw new ConflictException('The configured invoice account is invalid.');
    return [string(bank.holder), string(bank.bank), string(bank.branch), 'IFSC ' + string(bank.ifsc), 'Account ' + account]
      .filter(Boolean).join('\n');
  }
}
