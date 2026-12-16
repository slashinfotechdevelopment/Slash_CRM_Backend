import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type OrganizationTaxVersion } from '../../../generated/prisma/client';
import { coursePricing } from '../../catalog/utils/course-pricing.util';
import { commercialTaxContext, effectiveTax, supplyTypes, taxClassifications as classes } from '../repositories/commercial-tax-context.repository';
import { bad, checkVersion, choice, codeText, dateOnly, decimal, idText, object, optionalBool, pageNumbers, requiredText } from '../utils/settings-input.util';
import { settingsPermissions as p } from '../constants/settings-permissions.constants';
import { SettingsStoreService, type Actor, type Tx } from './settings-store.service';


const kolkataDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata',
  year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const rowView = (row: OrganizationTaxVersion) => ({
  ...row, effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10),
  effectiveTo: row.effectiveTo?.toISOString().slice(0, 10) ?? null,
  cgst: row.cgst.toFixed(4), sgst: row.sgst.toFixed(4), igst: row.igst.toFixed(4),
});

export function previewCommercialTax(input: {
  fee: string; registrationFee?: string; currency: string; mode: 'INCLUSIVE' | 'EXCLUSIVE';
  discountType?: 'FIXED' | 'PERCENT'; discountValue?: string;
  taxes: Array<{ kind: 'CGST' | 'SGST' | 'IGST'; rate: Prisma.Decimal }>;
}) {
  const totalRate = input.taxes.reduce((value, row) => value.plus(row.rate), new Prisma.Decimal(0));
  const price = coursePricing({ fee: input.fee, registrationFee: input.registrationFee, currency: input.currency,
    discountValue: input.discountValue, discountType: input.discountType,
    taxTreatment: totalRate.isZero() ? 'NONE' : input.mode, taxRate: totalRate.isZero() ? null : totalRate });
  const total = new Prisma.Decimal(price.taxAmount);
  let assigned = new Prisma.Decimal(0);
  const components = input.taxes.map((item, index) => {
    const amount = index === input.taxes.length - 1 ? total.minus(assigned) :
      total.mul(item.rate).div(totalRate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    assigned = assigned.plus(amount);
    return { kind: item.kind, rate: item.rate.toFixed(4), amount: amount.toFixed(2) };
  });
  return { ...price, totalRate: totalRate.toFixed(4), components };
}

@Injectable()
export class TaxSettingsService {
  constructor(private readonly store: SettingsStoreService) {}

  codes(actor: Actor, page: unknown, limit: unknown) {
    const { size, skip, page: current } = pageNumbers(page, limit);
    return this.store.read(actor, p.taxView, async tx => ({
      items: await tx.organizationTaxCode.findMany({ take: size, skip, orderBy: { code: 'asc' } }),
      total: await tx.organizationTaxCode.count(), page: current, limit: size,
    }));
  }

  createCode(actor: Actor, input: unknown) {
    const body = object(input, ['code', 'name', 'classification']);
    return this.store.write(actor, p.taxManage, async tx => {
      const row = await tx.organizationTaxCode.create({ data: {
        code: codeText(body.code), name: requiredText(body.name, 'tax code name', 100),
        classification: choice(body.classification, classes, 'tax classification'),
      } });
      await this.store.audit(tx, actor, 'TAX_CODE', row.id, 'CREATE', { classification: row.classification });
      return row;
    });
  }

  versions(actor: Actor, code: string, page: unknown, limit: unknown) {
    const taxCodeId = idText(code);
    const { size, skip, page: current } = pageNumbers(page, limit);
    return this.store.read(actor, p.taxView, async tx => ({
      items: (await tx.organizationTaxVersion.findMany({ where: { taxCodeId }, orderBy: [{ effectiveFrom: 'desc' }, { id: 'asc' }],
        take: size, skip })).map(rowView),
      total: await tx.organizationTaxVersion.count({ where: { taxCodeId } }), page: current, limit: size,
    }));
  }

  private async requiredCode(tx: Tx, id: string) {
    const code = await tx.organizationTaxCode.findUnique({ where: { id: idText(id) } });
    if (!code) throw new NotFoundException('Tax code not found.');
    return code;
  }

  private async requiredVersion(tx: Tx, id: string) {
    const version = await tx.organizationTaxVersion.findUnique({ where: { id: idText(id) } });
    if (!version) throw new NotFoundException('Tax version not found.');
    return version;
  }

  saveVersion(actor: Actor, input: unknown, target: { code: string } | { versionId: string }) {
    const fields = ['effectiveFrom', 'effectiveTo', 'cgst', 'sgst', 'igst', 'reference'];
    const body = object(input, 'code' in target ? fields : ['version', ...fields]);
    return this.store.write(actor, p.taxManage, async tx => {
      const row = 'versionId' in target ? await this.requiredVersion(tx, target.versionId) : null;
      if (row) {
        checkVersion(body.version, row.version);
        if (row.status !== 'DRAFT') throw new ConflictException('Only draft rates can be edited.');
      }
      const code = await this.requiredCode(tx, 'code' in target ? target.code : row!.taxCodeId);
      const effectiveFrom = body.effectiveFrom === undefined && row ? row.effectiveFrom : dateOnly(body.effectiveFrom, 'effective start date');
      const effectiveTo = body.effectiveTo === undefined ? row?.effectiveTo ?? null :
        body.effectiveTo === null ? null : dateOnly(body.effectiveTo, 'effective end date');
      if (effectiveTo && effectiveTo <= effectiveFrom) bad('effective interval');
      const rate = (key: 'cgst' | 'sgst' | 'igst') =>
        decimal(body[key] === undefined ? row?.[key].toString() : body[key], key.toUpperCase() + ' rate', 4, '100');
      const cgst = rate('cgst'), sgst = rate('sgst'), igst = rate('igst');
      if (!igst.eq(cgst.plus(sgst)) || (code.classification === 'TAXABLE' && (cgst.isZero() || sgst.isZero())) ||
          (code.classification !== 'TAXABLE' && !igst.isZero()))
        bad('tax component rates for this classification');
      const data = { effectiveFrom, effectiveTo, cgst, sgst, igst,
        reference: requiredText(body.reference === undefined ? row?.reference : body.reference, 'tax reference', 240),
        version: (row?.version ?? 0) + 1 };
      const version = row ? await tx.organizationTaxVersion.update({ where: { id: row.id }, data }) :
        await tx.organizationTaxVersion.create({ data: { ...data, taxCodeId: code.id } });
      await this.store.audit(tx, actor, 'TAX_VERSION', version.id, row ? 'UPDATE' : 'CREATE',
        { version: version.version, status: version.status, fields: fields.filter(field => Object.hasOwn(body, field)) });
      return rowView(version);
    });
  }

  publish(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'replaceOpen']);
    return this.store.write(actor, p.taxManage, async tx => {
      const row = await this.requiredVersion(tx, id);
      checkVersion(body.version, row.version);
      if (row.status !== 'DRAFT') throw new ConflictException('Only draft rates can be published.');
      if (row.effectiveTo && row.effectiveTo <= dateOnly(kolkataDate(), 'today'))
        throw new ConflictException('A published period must extend beyond the current business date.');
      const overlaps = await tx.organizationTaxVersion.findMany({
        where: { taxCodeId: row.taxCodeId, status: { in: ['PUBLISHED', 'RETIRED'] },
          ...(row.effectiveTo && { effectiveFrom: { lt: row.effectiveTo } }),
          OR: [{ effectiveTo: null }, { effectiveTo: { gt: row.effectiveFrom } }] },
      });
      if (overlaps.length > 0) {
        const prior = overlaps[0];
        if (!optionalBool(body.replaceOpen) || overlaps.length !== 1 || prior.status !== 'PUBLISHED' ||
            prior.effectiveTo !== null || prior.effectiveFrom >= row.effectiveFrom ||
            row.effectiveFrom < dateOnly(kolkataDate(), 'today'))
          throw new ConflictException('The tax version overlaps another effective period.');
        const closed = await tx.organizationTaxVersion.update({ where: { id: prior.id },
          data: { effectiveTo: row.effectiveFrom, version: { increment: 1 } } });
        await this.store.audit(tx, actor, 'TAX_VERSION', prior.id, 'UPDATE',
          { version: closed.version, status: closed.status, fields: ['effectiveTo'] });
      }
      const saved = await tx.organizationTaxVersion.update({ where: { id: row.id },
        data: { version: { increment: 1 }, status: 'PUBLISHED' } });
      await this.store.audit(tx, actor, 'TAX_VERSION', row.id, 'STATUS_CHANGE',
        { version: saved.version, status: saved.status });
      return rowView(saved);
    });
  }

  retire(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version', 'effectiveTo']);
    return this.store.write(actor, p.taxManage, async tx => {
      const row = await this.requiredVersion(tx, id);
      checkVersion(body.version, row.version);
      if (row.status !== 'PUBLISHED') throw new ConflictException('Only published rates can be retired.');
      const effectiveTo = body.effectiveTo === undefined && row.effectiveTo ? row.effectiveTo : dateOnly(body.effectiveTo, 'retirement date');
      if (effectiveTo <= row.effectiveFrom || (row.effectiveTo && effectiveTo > row.effectiveTo) ||
          (effectiveTo < dateOnly(kolkataDate(), 'today') && effectiveTo.getTime() !== row.effectiveTo?.getTime()))
        bad('prospective retirement date');
      const saved = await tx.organizationTaxVersion.update({ where: { id: row.id },
        data: { version: { increment: 1 }, status: 'RETIRED', effectiveTo } });
      await this.store.audit(tx, actor, 'TAX_VERSION', row.id, 'STATUS_CHANGE',
        { version: saved.version, status: saved.status, fields: ['effectiveTo'] });
      return rowView(saved);
    });
  }

  preview(actor: Actor, input: unknown) {
    const body = object(input, ['taxCodeId', 'taxDate', 'placeState', 'supplyKind', 'eligibilityReference',
      'mode', 'fee', 'registrationFee', 'discountType', 'discountValue', 'currency']);
    const taxDate = dateOnly(body.taxDate, 'tax date');
    return this.store.read(actor, p.taxView, async tx => {
      const code = await this.requiredCode(tx, idText(body.taxCodeId));
      const version = await tx.organizationTaxVersion.findFirst({ where: { taxCodeId: code.id,
        ...effectiveTax(taxDate) } });
      if (!version) throw new NotFoundException('No tax rate is effective on that date.');
      const org = await tx.organizationProfile.findUnique({ where: { id: 1 }, select: { supplierState: true, gstin: true } });
      const kind = choice(body.supplyKind, supplyTypes, 'declared supply type');
      const { taxes, place, supplierState } = commercialTaxContext({ classification: code.classification,
        organization: org, supplyKind: kind, placeState: body.placeState, version, eligibilityReference: body.eligibilityReference });
      const amount = (key: 'fee' | 'registrationFee') => decimal(body[key], key, 2, '99999999999999.99').toFixed(2);
      const finance = await tx.organizationFinanceSettings.findUnique({ where: { profileId: 1 }, select: { currency: true } });
      const result = previewCommercialTax({ fee: amount('fee'),
        registrationFee: body.registrationFee === undefined ? undefined : amount('registrationFee'), taxes,
        currency: body.currency === undefined ? finance?.currency ?? 'INR' : requiredText(body.currency, 'currency', 3),
        mode: choice(body.mode, ['INCLUSIVE', 'EXCLUSIVE'], 'price treatment'),
        discountType: body.discountType === undefined ? undefined : choice(body.discountType, ['FIXED', 'PERCENT'] as const, 'discount type'),
        discountValue: body.discountValue === undefined ? undefined : requiredText(body.discountValue, 'discount value', 19) });
      decimal(result.finalPayableAmount, 'total payable', 2, '99999999999999.99');
      return { ...result, taxVersionId: version.id, taxCodeId: code.id, classification: code.classification,
        supplyKind: kind, supplierState, placeState: place,
        priceTreatment: body.mode, effectiveDate: taxDate.toISOString().slice(0, 10) };
    });
  }
}
