import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ServiceOffering } from '../../../generated/prisma/client';
import {
  AuditAction,
  OfferingType,
  RecordStatus,
} from '../../../generated/prisma/enums';
import {
  CatalogAccessService,
  catalogPermissions,
  type CatalogActor,
} from './catalog-access.service';
import { CatalogCodeService } from './catalog-code.service';
import { CatalogPersistenceService } from './catalog-persistence.service';

export const development = { type: OfferingType.DEVELOPMENT };
export const activeCatalogParent = {
  status: RecordStatus.ACTIVE,
  deletedAt: null,
};
const currencies = new Set(Intl.supportedValuesOf('currency'));
export const offeringRelations = {
  category: { select: { id: true, code: true, name: true, status: true } },
  department: { select: { id: true, code: true, name: true, status: true } },
  technologies: {
    where: { removedAt: null, technology: { deletedAt: null } },
    orderBy: { technologyId: 'asc' },
    select: {
      technology: {
        select: { id: true, code: true, name: true, status: true },
      },
    },
  },
} satisfies Prisma.ServiceOfferingInclude;

export class CatalogOfferingRecordsService {
  constructor(
    protected readonly db: CatalogPersistenceService,
    protected readonly access: CatalogAccessService,
    protected readonly codes: CatalogCodeService,
  ) {}

  protected record(tx: Prisma.TransactionClient, id: string) {
    return tx.serviceOffering.findUniqueOrThrow({
      where: { id },
      include: offeringRelations,
    });
  }

  protected async forMutation(
    tx: Prisma.TransactionClient,
    id: string,
    actor: CatalogActor,
    permission?: string,
    type: OfferingType = OfferingType.DEVELOPMENT,
  ) {
    const grant = await this.access.resolve(
      tx,
      actor,
      type === OfferingType.COURSE
        ? catalogPermissions.courses
        : type === OfferingType.INTERNSHIP
          ? catalogPermissions.internships
          : catalogPermissions.development,
    );
    const extra = permission
      ? await this.access.resolve(tx, actor, permission)
      : undefined;
    const scopes = [this.access.offeringWhere(grant)];
    if (extra) scopes.push(this.access.offeringWhere(extra));
    await tx.$queryRaw`SELECT id FROM service_offerings WHERE id = ${id} AND type = ${type} FOR UPDATE`;
    const current = await tx.serviceOffering.findFirst({
      where: {
        id,
        type,
        deletedAt:
          permission === catalogPermissions.restore ? { not: null } : null,
        AND: scopes,
      },
    });
    if (!current)
      throw new NotFoundException('Development offering not found.');
    return { current, grant, extra };
  }

  async checkParents(
    tx: Prisma.TransactionClient,
    categoryId?: string,
    departmentId?: string,
    active?: boolean,
  ) {
    const lifecycle = active ? activeCatalogParent : { deletedAt: null };
    if (
      categoryId &&
      !(await tx.serviceCategory.findFirst({
        where: { id: categoryId, ...lifecycle },
        select: { id: true },
      }))
    ) {
      throw new ConflictException(
        'The selected service category is unavailable.',
      );
    }
    if (
      departmentId &&
      !(await tx.department.findFirst({
        where: { id: departmentId, ...lifecycle },
        select: { id: true },
      }))
    ) {
      throw new ConflictException('The selected department is unavailable.');
    }
  }

  async checkTechnologies(tx: Prisma.TransactionClient, ids: string[]) {
    if (!ids.length) return;
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('Technology IDs must be unique.');
    const count = await tx.technologyCategory.count({
      where: { id: { in: ids }, ...activeCatalogParent },
    });
    if (count !== ids.length)
      throw new BadRequestException(
        'One or more selected technologies are unavailable.',
      );
  }

  protected async save(
    tx: Prisma.TransactionClient,
    actor: CatalogActor,
    current: ServiceOffering,
    patch: Prisma.ServiceOfferingUncheckedUpdateInput,
    action: AuditAction,
  ) {
    const updated = await tx.serviceOffering.update({
      where: { id: current.id },
      data: { ...patch, updatedById: actor.sub },
      include: offeringRelations,
    });
    await this.db.history(
      tx,
      actor,
      action,
      'SERVICE_OFFERING',
      current.id,
      current,
      updated,
    );
    return updated;
  }
  protected checkPricing(fields: {
    startingPrice?: Prisma.Decimal | string | null;
    maximumEstimatedPrice?: Prisma.Decimal | string | null;
    priceCurrency?: string | null;
    estimatedDurationValue?: number | null;
    estimatedDurationUnit?: string | null;
  }) {
    const {
      startingPrice,
      maximumEstimatedPrice,
      priceCurrency,
      estimatedDurationValue,
      estimatedDurationUnit,
    } = fields;
    if (priceCurrency && !currencies.has(priceCurrency))
      throw new BadRequestException('Unsupported price currency.');
    if (
      (startingPrice != null || maximumEstimatedPrice != null) &&
      !priceCurrency
    ) {
      throw new BadRequestException(
        'Currency is required when a price is supplied.',
      );
    }
    if (
      maximumEstimatedPrice != null &&
      (startingPrice == null ||
        new Prisma.Decimal(startingPrice).greaterThan(maximumEstimatedPrice))
    ) {
      throw new BadRequestException(
        'A maximum price requires a starting price at or below it.',
      );
    }
    if ((estimatedDurationValue == null) !== (estimatedDurationUnit == null)) {
      throw new BadRequestException(
        'Supply both estimated duration value and unit.',
      );
    }
  }
}
