import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AuditAction,
  CatalogStatus,
  OfferingType,
} from '../../../generated/prisma/enums';
import {
  CatalogAccessService,
  catalogPermissions,
  type CatalogActor,
} from './catalog-access.service';
import { CatalogCodeService } from './catalog-code.service';
import { CatalogPersistenceService } from './catalog-persistence.service';
import type {
  CreateDevelopmentOfferingDto,
  UpdateDevelopmentOfferingDto,
} from '../dto/catalog.dto';

import { CatalogOfferingQueriesService } from './catalog-offering-queries.service';
import { development } from './catalog-offering-records.service';
export {
  activeCatalogParent,
  offeringRelations,
} from './catalog-offering-records.service';

@Injectable()
export class CatalogOfferingsService extends CatalogOfferingQueriesService {
  constructor(
    db: CatalogPersistenceService,
    access: CatalogAccessService,
    codes: CatalogCodeService,
  ) {
    super(db, access, codes);
  }

  create(dto: CreateDevelopmentOfferingDto, actor: CatalogActor) {
    if (dto.type !== undefined && dto.type !== OfferingType.DEVELOPMENT) {
      throw new BadRequestException(
        'Only development offerings can be created in this phase.',
      );
    }
    return this.db.write(async (tx) => {
      const grant = await this.access.resolve(
        tx,
        actor,
        catalogPermissions.development,
      );
      this.access.assertDepartment(grant, dto.departmentId);
      await this.checkParents(tx, dto.categoryId, dto.departmentId, true);
      const { technologyIds = [], type: _type, ...fields } = dto;
      this.checkPricing(fields);
      await this.checkTechnologies(tx, technologyIds);
      const created = await tx.serviceOffering.create({
        data: {
          ...fields,
          ...development,
          createdById: actor.sub,
          code: await this.codes.nextDevelopmentCode(tx),
        },
      });
      if (technologyIds.length) {
        await tx.offeringTechnology.createMany({
          data: technologyIds.map((technologyId) => ({
            offeringId: created.id,
            technologyId,
          })),
        });
      }
      const result = await this.record(tx, created.id);
      await this.db.history(
        tx,
        actor,
        AuditAction.CREATE,
        'SERVICE_OFFERING',
        created.id,
        undefined,
        {
          ...created,
          technologyIds,
        },
      );
      return result;
    });
  }

  update(id: string, dto: UpdateDevelopmentOfferingDto, actor: CatalogActor) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Provide at least one field to update.');
    }
    return this.db.write(async (tx) => {
      const { current, grant } = await this.forMutation(tx, id, actor);
      if (
        dto.departmentId !== undefined &&
        dto.departmentId !== current.departmentId
      ) {
        this.access.assertDepartment(grant, dto.departmentId);
        await this.checkParents(tx, undefined, dto.departmentId, true);
      }
      if (
        dto.categoryId !== undefined &&
        dto.categoryId !== current.categoryId
      ) {
        await this.checkParents(tx, dto.categoryId, undefined, true);
      }
      this.checkPricing({
        startingPrice:
          dto.startingPrice === undefined
            ? current.startingPrice
            : dto.startingPrice,
        maximumEstimatedPrice:
          dto.maximumEstimatedPrice === undefined
            ? current.maximumEstimatedPrice
            : dto.maximumEstimatedPrice,
        priceCurrency:
          dto.priceCurrency === undefined
            ? current.priceCurrency
            : dto.priceCurrency,
        estimatedDurationValue:
          dto.estimatedDurationValue === undefined
            ? current.estimatedDurationValue
            : dto.estimatedDurationValue,
        estimatedDurationUnit:
          dto.estimatedDurationUnit === undefined
            ? current.estimatedDurationUnit
            : dto.estimatedDurationUnit,
      });
      return this.save(tx, actor, current, dto, AuditAction.UPDATE);
    });
  }

  status(id: string, status: CatalogStatus, actor: CatalogActor) {
    return this.db.write(async (tx) => {
      const { current } = await this.forMutation(tx, id, actor);
      if (current.status === status) return this.record(tx, id);
      if (status === CatalogStatus.DRAFT) {
        throw new BadRequestException(
          'An activated or inactive offering cannot return to draft.',
        );
      }
      if (status === CatalogStatus.ACTIVE) {
        await this.checkParents(
          tx,
          current.categoryId,
          current.departmentId,
          true,
        );
      }
      return this.save(
        tx,
        actor,
        current,
        { status },
        AuditAction.STATUS_CHANGE,
      );
    });
  }

  archive(id: string, actor: CatalogActor) {
    return this.db.write(async (tx) => {
      const { current } = await this.forMutation(
        tx,
        id,
        actor,
        catalogPermissions.archive,
      );
      return this.save(
        tx,
        actor,
        current,
        { deletedAt: new Date(), deletedById: actor.sub },
        AuditAction.DELETE,
      );
    });
  }

  restore(id: string, actor: CatalogActor) {
    return this.db.write(async (tx) => {
      const { current, grant, extra } = await this.forMutation(
        tx,
        id,
        actor,
        catalogPermissions.restore,
      );
      this.access.assertDepartment(grant, current.departmentId);
      if (extra) this.access.assertDepartment(extra, current.departmentId);
      await this.checkParents(
        tx,
        current.categoryId,
        current.departmentId,
        false,
      );
      return this.save(
        tx,
        actor,
        current,
        { deletedAt: null, deletedById: null },
        AuditAction.RESTORE,
      );
    });
  }

  mapTechnologies(
    id: string,
    technologyIds: string[],
    actor: CatalogActor,
    type: OfferingType = OfferingType.DEVELOPMENT,
  ) {
    return this.db.write(async (tx) => {
      const { current } = await this.forMutation(
        tx,
        id,
        actor,
        undefined,
        type,
      );
      if (new Set(technologyIds).size !== technologyIds.length) {
        throw new BadRequestException('Technology IDs must be unique.');
      }
      const mappings = await tx.offeringTechnology.findMany({
        where: { offeringId: id },
      });
      const before = mappings
        .filter(({ removedAt }) => !removedAt)
        .map(({ technologyId }) => technologyId);
      const added = technologyIds.filter(
        (technologyId) => !before.includes(technologyId),
      );
      const removed = before.filter(
        (technologyId) => !technologyIds.includes(technologyId),
      );
      if (!added.length && !removed.length) return this.record(tx, id);
      await this.checkTechnologies(tx, added);
      if (removed.length) {
        await tx.offeringTechnology.updateMany({
          where: { offeringId: id, technologyId: { in: removed } },
          data: { removedAt: new Date() },
        });
      }
      for (const technologyId of added) {
        await tx.offeringTechnology.upsert({
          where: { offeringId_technologyId: { offeringId: id, technologyId } },
          update: { removedAt: null },
          create: { offeringId: id, technologyId },
        });
      }
      await tx.serviceOffering.update({
        where: { id },
        data: { updatedById: actor.sub },
      });
      await this.db.history(
        tx,
        actor,
        AuditAction.UPDATE,
        'SERVICE_OFFERING',
        current.id,
        { technologyIds: before },
        { technologyIds },
      );
      return this.record(tx, id);
    });
  }
}
