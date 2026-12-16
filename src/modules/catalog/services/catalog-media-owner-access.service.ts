import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { CatalogMediaPurpose, OfferingType } from '../../../generated/prisma/enums';
import { CatalogAccessService, catalogPermissions as p, type CatalogActor } from './catalog-access.service';

export interface MediaOwner {
  offeringId: string;
  planId?: string;
}

export const mediaOwnerFields = (owner: MediaOwner) => ({
  offeringId: owner.offeringId,
  planId: owner.planId ?? null,
});

const offeringPermission = {
  DEVELOPMENT: p.development,
  COURSE: p.courses,
  INTERNSHIP: p.internships,
};

@Injectable()
export class CatalogMediaOwnerAccessService {
  constructor(private readonly access: CatalogAccessService) {}

  async resolve(
    tx: Prisma.TransactionClient,
    owner: MediaOwner,
    actor: CatalogActor,
    options: { historical?: boolean; write?: boolean; extra?: string } = {},
  ) {
    const view = await this.access.resolve(tx, actor, p.view);
    if (options.write)
      await tx.$queryRaw`SELECT id FROM service_offerings WHERE id = ${owner.offeringId} FOR UPDATE`;
    const offering = await tx.serviceOffering.findFirst({
      where: {
        id: owner.offeringId, AND: [this.access.offeringWhere(view)],
        deletedAt: options.historical ? undefined : null,
        category: options.historical ? undefined : { deletedAt: null },
        department: options.historical ? undefined : { deletedAt: null },
      },
      select: { id: true, type: true, deletedAt: true, departmentId: true, createdById: true },
    });
    if (!offering) throw new NotFoundException('Catalog media owner not found.');
    if (options.historical) await this.checkGrant(tx, owner, actor, p.archivedView);
    if (options.write) {
      const manage = owner.planId && offering.type !== OfferingType.DEVELOPMENT
        ? offering.type === OfferingType.COURSE ? p.coursePlans : p.internshipPlans
        : offeringPermission[offering.type];
      await this.checkGrant(tx, owner, actor, p.media);
      await this.checkGrant(tx, owner, actor, manage);
      if (options.extra) await this.checkGrant(tx, owner, actor, options.extra);
    }
    if (!owner.planId) return { type: offering.type, archived: Boolean(offering.deletedAt) };
    const plan = offering.type !== OfferingType.DEVELOPMENT && await tx.offeringPlan.findFirst({
      where: { id: owner.planId, offeringId: owner.offeringId, deletedAt: options.historical ? undefined : null },
      select: { deletedAt: true },
    });
    if (!plan) throw new NotFoundException('Catalog media plan not found.');
    return { type: offering.type, archived: Boolean(offering.deletedAt || plan.deletedAt) };
  }

  validatePurpose(owner: MediaOwner, type: OfferingType, purpose: CatalogMediaPurpose) {
    const serviceFile = purpose === CatalogMediaPurpose.SERVICE_IMAGE;
    const sample = purpose === CatalogMediaPurpose.SAMPLE_CERTIFICATE;
    if ((serviceFile && type !== OfferingType.DEVELOPMENT) ||
        (sample && type === OfferingType.DEVELOPMENT) ||
        (owner.planId && purpose === CatalogMediaPurpose.BANNER))
      throw new BadRequestException('This attachment type is unavailable for the selected owner.');
  }

  private async checkGrant(tx: Prisma.TransactionClient, owner: MediaOwner, actor: CatalogActor, permission: string) {
    const grant = await this.access.resolve(tx, actor, permission);
    const visible = await tx.serviceOffering.findFirst({
      where: { id: owner.offeringId, AND: [this.access.offeringWhere(grant)] },
      select: { id: true },
    });
    if (!visible) throw new NotFoundException('Catalog media owner not found.');
  }
}
