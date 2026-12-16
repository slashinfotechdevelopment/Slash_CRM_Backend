import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, ServiceCategory } from '../../../generated/prisma/client';
import { AuditAction, RecordStatus } from '../../../generated/prisma/enums';
import {
  CatalogAccessService,
  catalogPermissions,
  type CatalogActor,
} from './catalog-access.service';
import { CatalogPersistenceService } from './catalog-persistence.service';
import {
  CatalogMaster,
  CreateCatalogMasterDto,
  UpdateCatalogMasterDto,
} from '../dto/catalog.dto';

import {
  CatalogMasterQueriesService,
  type MasterUpdate,
} from './catalog-master-queries.service';
@Injectable()
export class CatalogMastersService extends CatalogMasterQueriesService {
  constructor(db: CatalogPersistenceService, access: CatalogAccessService) {
    super(db, access);
  }

  create(
    master: CatalogMaster,
    dto: CreateCatalogMasterDto,
    actor: CatalogActor,
  ) {
    return this.db.write(async (tx) => {
      this.access.assertMasterCreate(
        await this.access.resolve(tx, actor, catalogPermissions[master]),
      );
      const created = await this.records(tx, master).create({
        data: { ...dto, createdById: actor.sub },
      });
      await this.db.history(
        tx,
        actor,
        AuditAction.CREATE,
        this.entity(master),
        created.id,
        undefined,
        created,
      );
      return created;
    });
  }

  update(
    master: CatalogMaster,
    id: string,
    dto: UpdateCatalogMasterDto,
    actor: CatalogActor,
  ) {
    if (!Object.values(dto).some((value) => value !== undefined)) {
      throw new BadRequestException('Provide at least one field to update.');
    }
    return this.mutate(master, id, actor, AuditAction.UPDATE, () => dto);
  }

  status(
    master: CatalogMaster,
    id: string,
    status: RecordStatus,
    actor: CatalogActor,
  ) {
    return this.mutate(
      master,
      id,
      actor,
      AuditAction.STATUS_CHANGE,
      (_, current) => (current.status === status ? undefined : { status }),
    );
  }

  archive(master: CatalogMaster, id: string, actor: CatalogActor) {
    return this.mutate(master, id, actor, AuditAction.DELETE, async (tx) => {
      if (
        master === CatalogMaster.Categories &&
        (await tx.serviceOffering.count({
          where: { categoryId: id, deletedAt: null },
        }))
      ) {
        throw new ConflictException(
          'Archive dependent offerings before archiving the category.',
        );
      }
      return { deletedAt: new Date(), deletedById: actor.sub };
    });
  }

  restore(master: CatalogMaster, id: string, actor: CatalogActor) {
    return this.mutate(master, id, actor, AuditAction.RESTORE, () => ({
      deletedAt: null,
      deletedById: null,
    }));
  }

  private mutate(
    master: CatalogMaster,
    id: string,
    actor: CatalogActor,
    action: AuditAction,
    change: (
      tx: Prisma.TransactionClient,
      current: ServiceCategory,
    ) => MasterUpdate | undefined | Promise<MasterUpdate | undefined>,
  ) {
    return this.db.write(async (tx) => {
      const grant = await this.access.resolve(
        tx,
        actor,
        catalogPermissions[master],
      );
      const scopes = [this.access.masterWhere(grant)];
      const restoring = action === AuditAction.RESTORE;
      if (restoring || action === AuditAction.DELETE) {
        const code = restoring
          ? catalogPermissions.restore
          : catalogPermissions.archive;
        scopes.push(
          this.access.masterWhere(await this.access.resolve(tx, actor, code)),
        );
      }
      const records = this.records(tx, master);
      const current = await records.findFirst({
        where: { id, deletedAt: restoring ? { not: null } : null, AND: scopes },
      });
      if (!current) throw new NotFoundException('Catalog record not found.');
      const patch = await change(tx, current);
      if (!patch) return current;
      const updated = await records.update({
        where: { id },
        data: { ...patch, updatedById: actor.sub },
      });
      await this.db.history(
        tx,
        actor,
        action,
        this.entity(master),
        id,
        current,
        updated,
      );
      return updated;
    });
  }
}
