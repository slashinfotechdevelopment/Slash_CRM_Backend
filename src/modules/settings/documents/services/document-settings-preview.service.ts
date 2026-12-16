import { Injectable } from '@nestjs/common';
import { object } from '../../utils/settings-input.util';
import { SettingsStoreService, type Actor } from '../../services/settings-store.service';
import { DocumentNumberingService, documentType, previewDay } from './document-numbering.service';
import { documentPermissions } from '../constants/document-permissions.constants';
import { DocumentPreferencesService } from './document-preferences.service';

@Injectable()
export class DocumentSettingsPreviewService {
  constructor(
    private readonly store: SettingsStoreService,
    private readonly numbers: DocumentNumberingService,
    private readonly preferences: DocumentPreferencesService,
  ) {}

  preview(actor: Actor, input: unknown) {
    const body = object(input, ['documentType', 'asOf']);
    const type = documentType(body.documentType);
    const day = previewDay(body.asOf);
    return this.store.read(actor, documentPermissions.view, async tx => {
      const numbering = await this.numbers.preview(tx, type, day);
      const preferences = type === 'QUOTATION' || type === 'INVOICE' ? await this.preferences.resolve(tx, type) : null;
      const profile = await tx.organizationProfile.findUnique({ where: { id: 1 }, select: {
        displayName: true, legalName: true, website: true, gstin: true,
        addresses: { where: { kind: 'REGISTERED' }, select: { line1: true, line2: true, city: true, region: true, postalCode: true, country: true } },
      } });
      return { documentType: type, ...numbering, profile, preferences };
    });
  }
}
