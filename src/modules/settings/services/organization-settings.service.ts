import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { bad, checkVersion, choice, nullableText, object, optionalBool, requiredText } from '../utils/settings-input.util';
import { settingsPermissions as p } from '../constants/settings-permissions.constants';
import { SettingsSecretsService } from './settings-secrets.service';
import { SettingsStoreService, type Actor, type Tx } from './settings-store.service';

const profileFields = ['displayName', 'legalName', 'website', 'gstin', 'pan', 'supplierState',
  'registrationType', 'registrationNumber', 'authorizedContact', 'authorizedRole', 'addresses', 'contacts'] as const;
const defaults = { version: 0, timezone: 'Asia/Kolkata', locale: 'en-IN', dateFormat: 'DD/MM/YYYY',
  timeFormat: '12_HOUR', contactPreference: null, officeStart: null, officeEnd: null };
const display = (row: Pick<typeof defaults, 'timezone' | 'locale' | 'dateFormat' | 'timeFormat'>) => ({
  timezone: row.timezone, locale: row.locale, dateFormat: row.dateFormat, timeFormat: row.timeFormat,
});
const states = new Set(Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, '0')).filter(s => s !== '25' && s !== '28'));
export const gstState = (value: unknown) => {
  const state = requiredText(value, 'GST jurisdiction', 2);
  return states.has(state) ? state : bad('GST jurisdiction');
};

function address(value: unknown) {
  const row = object(value, ['kind', 'line1', 'line2', 'city', 'region', 'postalCode', 'country']);
  return {
    kind: choice(row.kind, ['REGISTERED', 'OFFICE'], 'address kind'),
    line1: requiredText(row.line1, 'address line', 180), line2: nullableText(row.line2, 'address line', 180),
    city: requiredText(row.city, 'city', 100), region: requiredText(row.region, 'state or region', 100),
    country: requiredText(row.country, 'country code', 2, /^[A-Za-z]{2}$/).toUpperCase(),
    postalCode: nullableText(row.postalCode, 'postal code', 20, /^[a-zA-Z0-9 -]+$/),
  };
}

function contact(value: unknown) {
  const row = object(value, ['purpose', 'channel', 'value', 'isPrimary']);
  const channel = choice(row.channel, ['PHONE', 'EMAIL'], 'contact channel');
  const phone = () => requiredText(requiredText(row.value, 'contact phone', 25, /^\+?[0-9][0-9 ()-]+$/)
    .replace(/[ ()-]/g, ''), 'contact phone', 16, /^\+?[0-9]{7,15}$/);
  return {
    purpose: choice(row.purpose, ['GENERAL', 'SALES', 'SUPPORT', 'BILLING', 'AUTHORIZED'], 'contact purpose'),
    channel,
    value: channel === 'EMAIL'
      ? requiredText(row.value, 'contact email', 191, /^[^\s@]+@[^\s@]+\.[^\s@]+$/).toLowerCase()
      : phone(),
    isPrimary: optionalBool(row.isPrimary),
  };
}

function items<T>(value: unknown, max: number, parse: (row: unknown) => T) {
  if (!Array.isArray(value) || value.length > max) bad('row list');
  return value.map(parse);
}

function website(value: unknown) {
  const url = nullableText(value, 'website', 255);
  if (!url) return url;
  try {
    const parsed = new URL(url);
    if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) return url;
  } catch { /* Validation error below. */ }
  return bad('website');
}

@Injectable()
export class OrganizationSettingsService {
  constructor(private readonly store: SettingsStoreService, private readonly secrets: SettingsSecretsService) {}

  async profileData(tx: Tx) {
    const org = await tx.organizationProfile.findUnique({
      where: { id: 1 },
      include: { addresses: { orderBy: { kind: 'asc' } }, contacts: { orderBy: { id: 'asc' } },
        logo: { select: { media: { select: { scanStatus: true, status: true, deletedAt: true } } } } },
    });
    const media = org?.logo?.media;
    return {
      version: org?.version ?? 0,
      configured: Boolean(org?.displayName && org.legalName && org.addresses.some(row => row.kind === 'REGISTERED')),
      displayName: org?.displayName ?? null, legalName: org?.legalName ?? null, website: org?.website ?? null,
      gstin: org?.gstin ?? null, panConfigured: Boolean(org?.panSecret), supplierState: org?.supplierState ?? null,
      registrationType: org?.registrationType ?? null, registrationNumber: org?.registrationNumber ?? null,
      authorizedContact: org?.authorizedContact ?? null, authorizedRole: org?.authorizedRole ?? null,
      addresses: org?.addresses.map(({ profileId: _profileId, ...row }) => row) ?? [],
      contacts: org?.contacts.map(({ profileId: _profileId, id: __, ...row }) => row) ?? [],
      logoAvailable: Boolean(media?.scanStatus === 'CLEAN' && media.status === 'ACTIVE' && !media.deletedAt),
    };
  }

  profile(actor: Actor) {
    return this.store.read(actor, p.profileView, tx => this.profileData(tx));
  }

  async experience(actor: Actor) {
    this.store.internal(actor);
    const [profile, preferences] = await Promise.all([
      this.store.db.organizationProfile.findUnique({ where: { id: 1 }, select: { displayName: true,
        logo: { select: { media: { select: { scanStatus: true, status: true, deletedAt: true } } } } } }),
      this.store.db.organizationGeneralSettings.findUnique({ where: { profileId: 1 } }),
    ]);
    const logo = profile?.logo?.media;
    return { displayName: profile?.displayName ?? null,
      logoAvailable: Boolean(logo?.scanStatus === 'CLEAN' && logo.status === 'ACTIVE' && !logo.deletedAt),
      ...display(preferences ?? defaults) };
  }

  updateProfile(actor: Actor, input: unknown) {
    const body = object(input, ['version', ...profileFields]);
    return this.store.write(actor, p.profileUpdate, async tx => {
      const row = await tx.organizationProfile.findUniqueOrThrow({ where: { id: 1 } });
      checkVersion(body.version, row.version);
      const gstin = nullableText(typeof body.gstin === 'string' ? body.gstin.toUpperCase() : body.gstin,
        'GSTIN', 15, /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/);
      const pan = nullableText(typeof body.pan === 'string' ? body.pan.toUpperCase() : body.pan,
        'PAN', 10, /^[A-Z]{5}\d{4}[A-Z]$/);
      const supplierState = body.supplierState === undefined ? undefined : body.supplierState === null || body.supplierState === ''
        ? null : gstState(body.supplierState);
      const activeGstin = gstin === undefined ? row.gstin : gstin;
      if (activeGstin && activeGstin.slice(0, 2) !== (supplierState === undefined ? row.supplierState : supplierState))
        bad('GSTIN jurisdiction');
      if (activeGstin && (pan !== undefined || gstin !== undefined)) {
        const activePan = pan === undefined && row.panSecret ? this.secrets.open(row.panSecret, 'organization:pan') : pan;
        if (activePan && activeGstin.slice(2, 12) !== activePan) bad('GSTIN and PAN combination');
      }
      const data: Prisma.OrganizationProfileUncheckedUpdateInput = {
        version: { increment: 1 }, gstin, supplierState, website: website(body.website),
        panSecret: pan === undefined ? undefined : pan === null ? null : this.secrets.seal(pan, 'organization:pan'),
        displayName: nullableText(body.displayName, 'display name', 160),
        legalName: nullableText(body.legalName, 'legal name', 180),
        registrationType: nullableText(body.registrationType, 'registration type', 50),
        registrationNumber: nullableText(body.registrationNumber, 'registration number', 80),
        authorizedContact: nullableText(body.authorizedContact, 'authorized contact', 120),
        authorizedRole: nullableText(body.authorizedRole, 'authorized role', 100),
      };
      if (body.addresses !== undefined) {
        const addresses = items(body.addresses, 2, address);
        if (new Set(addresses.map(item => item.kind)).size !== addresses.length) bad('unique address kinds');
        await tx.organizationAddress.deleteMany({ where: { profileId: 1 } });
        await tx.organizationAddress.createMany({ data: addresses });
      }
      if (body.contacts !== undefined) {
        const contacts = items(body.contacts, 25, contact);
        const slots = contacts.filter(item => item.isPrimary).map(item => item.purpose + item.channel);
        if (new Set(slots).size !== slots.length) bad('one primary contact per channel and purpose');
        await tx.organizationContact.deleteMany({ where: { profileId: 1 } });
        await tx.organizationContact.createMany({ data: contacts });
      }
      await tx.organizationProfile.update({ where: { id: 1 }, data });
      await this.store.audit(tx, actor, 'ORGANIZATION_PROFILE', '1', 'UPDATE', {
        version: row.version + 1, fields: profileFields.filter(key => Object.hasOwn(body, key)),
      });
      return this.profileData(tx);
    });
  }

  general(actor: Actor) {
    return this.store.read(actor, p.generalView, async tx =>
      await tx.organizationGeneralSettings.findUnique({ where: { profileId: 1 } }) ?? defaults);
  }

  updateGeneral(actor: Actor, input: unknown) {
    const fields = ['timezone', 'locale', 'dateFormat', 'timeFormat', 'contactPreference', 'officeStart', 'officeEnd'];
    const body = object(input, ['version', ...fields]);
    return this.store.write(actor, p.generalUpdate, async tx => {
      const current = await tx.organizationGeneralSettings.findUnique({ where: { profileId: 1 } }) ?? defaults;
      checkVersion(body.version, current.version);
      const timezone = body.timezone === undefined ? current.timezone : requiredText(body.timezone, 'timezone', 80);
      const locale = body.locale === undefined ? current.locale : requiredText(body.locale, 'locale', 20);
      try {
        if (Intl.DateTimeFormat.supportedLocalesOf([locale]).length !== 1) bad('locale');
        if (!/^(?:UTC|[A-Za-z][\w+-]*(?:\/[\w+-]+)+)$/.test(timezone)) bad('IANA display timezone');
        new Intl.DateTimeFormat(locale, { timeZone: timezone }).format();
      } catch { bad('IANA display timezone or supported locale'); }
      const hours = /^([01]\d|2[0-3]):[0-5]\d$/;
      const officeStart = body.officeStart === undefined ? current.officeStart : nullableText(body.officeStart, 'office start', 5, hours);
      const officeEnd = body.officeEnd === undefined ? current.officeEnd : nullableText(body.officeEnd, 'office end', 5, hours);
      if (Boolean(officeStart) !== Boolean(officeEnd) || (officeStart && officeStart === officeEnd)) bad('office hours');
      const data = { version: current.version + 1, timezone, locale, officeStart, officeEnd,
        dateFormat: body.dateFormat === undefined ? current.dateFormat :
          choice(body.dateFormat, ['DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY'], 'date format'),
        timeFormat: body.timeFormat === undefined ? current.timeFormat : choice(body.timeFormat, ['12_HOUR', '24_HOUR'], 'time format'),
        contactPreference: body.contactPreference === undefined ? current.contactPreference :
          body.contactPreference === null ? null : choice(body.contactPreference, ['EMAIL', 'PHONE'], 'contact preference') };
      const saved = await tx.organizationGeneralSettings.upsert({ where: { profileId: 1 }, create: data, update: data });
      await this.store.audit(tx, actor, 'ORGANIZATION_GENERAL', '1', 'UPDATE', {
        version: saved.version, fields: fields.filter(key => Object.hasOwn(body, key)),
      });
      return saved;
    });
  }
}
