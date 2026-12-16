import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import {
  AuditAction,
  OfferingAssignmentResponsibility,
  RecordStatus,
} from '../../../generated/prisma/enums';
import {
  catalogPermissions as p,
  type CatalogActor,
} from './catalog-access.service';
import {
  CatalogAssignmentAccessService,
  type AssignmentKind,
} from './catalog-assignment-access.service';
import { CatalogPersistenceService } from './catalog-persistence.service';
import type {
  AssignmentFieldsDto,
  CreateAssignmentDto,
  UpdateOfferingEmployeeAssignmentDto,
} from '../dto/catalog-assignments.dto';

@Injectable()
export class CatalogAssignmentMutationsService {
  constructor(
    private readonly db: CatalogPersistenceService,
    private readonly assignmentAccess: CatalogAssignmentAccessService,
  ) {}

  private dates(dto: AssignmentFieldsDto) {
    return {
      startDate:
        dto.startDate === undefined
          ? undefined
          : dto.startDate
            ? new Date(dto.startDate + 'T00:00:00.000Z')
            : null,
      endDate:
        dto.endDate === undefined
          ? undefined
          : dto.endDate
            ? new Date(dto.endDate + 'T00:00:00.000Z')
            : null,
    };
  }

  private validateDates(startDate?: Date | null, endDate?: Date | null) {
    if (startDate && endDate && startDate > endDate)
      throw new BadRequestException('Assignment end date must not precede its start date.');
  }

  private async clearPrimary(
    tx: Prisma.TransactionClient,
    offeringId: string,
    responsibility: OfferingAssignmentResponsibility,
    actorId: string,
    exceptId?: string,
  ) {
    const previous = await tx.offeringEmployee.findMany({
      where: {
        offeringId,
        responsibility,
        isPrimary: true,
        deletedAt: null,
        id: exceptId ? { not: exceptId } : undefined,
      },
      select: { id: true },
    });
    if (previous.length)
      await tx.offeringEmployee.updateMany({
        where: { id: { in: previous.map(({ id }) => id) } },
        data: { isPrimary: false, updatedById: actorId },
      });
    return previous.map(({ id }) => id);
  }

  create(
    offeringId: string,
    kind: AssignmentKind,
    responsibility: OfferingAssignmentResponsibility,
    dto: CreateAssignmentDto,
    actor: CatalogActor,
  ) {
    return this.db.write(async (tx) => {
      const permission = this.assignmentAccess.permission(responsibility);
      const parent = await this.assignmentAccess.parent(tx, offeringId, kind, actor, {
        permission,
        lock: true,
      });
      await this.assignmentAccess.eligibleEmployee(
        tx,
        dto.employeeId,
        parent.departmentId,
      );
      const dateData = this.dates(dto);
      this.validateDates(dateData.startDate, dateData.endDate);
      const replacedPrimaryIds = dto.isPrimary
        ? await this.clearPrimary(tx, offeringId, responsibility, actor.sub)
        : [];
      const created = await tx.offeringEmployee.create({
        data: {
          offeringId,
          employeeId: dto.employeeId,
          responsibility,
          isPrimary: dto.isPrimary ?? false,
          description: dto.description,
          ...dateData,
          createdById: actor.sub,
        },
      });
      await this.db.history(
        tx,
        actor,
        AuditAction.CREATE,
        'OFFERING_EMPLOYEE',
        created.id,
        undefined,
        { ...created, replacedPrimaryIds },
      );
      return created;
    });
  }

  update(
    offeringId: string,
    assignmentId: string,
    kind: AssignmentKind,
    responsibility: OfferingAssignmentResponsibility,
    dto: UpdateOfferingEmployeeAssignmentDto,
    actor: CatalogActor,
  ) {
    return this.db.write(async (tx) => {
      await this.assignmentAccess.parent(tx, offeringId, kind, actor, {
        permission: this.assignmentAccess.permission(responsibility),
        lock: true,
      });
      const existing = await this.assignmentAccess.assignment(
        tx,
        offeringId,
        assignmentId,
        responsibility,
      );
      if (!Object.values(dto).some((value) => value !== undefined))
        throw new BadRequestException('Provide at least one assignment change.');
      const dateData = this.dates(dto);
      this.validateDates(
        dateData.startDate === undefined ? existing.startDate : dateData.startDate,
        dateData.endDate === undefined ? existing.endDate : dateData.endDate,
      );
      const updated = await tx.offeringEmployee.update({
        where: { id: assignmentId },
        data: { description: dto.description, ...dateData, updatedById: actor.sub },
      });
      await this.db.history(tx, actor, AuditAction.UPDATE, 'OFFERING_EMPLOYEE', assignmentId, existing, updated);
      return updated;
    });
  }

  status(
    offeringId: string,
    assignmentId: string,
    kind: AssignmentKind,
    responsibility: OfferingAssignmentResponsibility,
    status: RecordStatus,
    actor: CatalogActor,
  ) {
    return this.db.write(async (tx) => {
      const parent = await this.assignmentAccess.parent(tx, offeringId, kind, actor, {
        permission: this.assignmentAccess.permission(responsibility),
        lock: true,
      });
      const existing = await this.assignmentAccess.assignment(tx, offeringId, assignmentId, responsibility);
      if (status === existing.status) return existing;
      if (status === RecordStatus.ACTIVE)
        await this.assignmentAccess.eligibleEmployee(tx, existing.employeeId, parent.departmentId);
      const updated = await tx.offeringEmployee.update({
        where: { id: assignmentId },
        data: {
          status,
          isPrimary: status === RecordStatus.INACTIVE ? false : existing.isPrimary,
          updatedById: actor.sub,
        },
      });
      await this.db.history(tx, actor, AuditAction.STATUS_CHANGE, 'OFFERING_EMPLOYEE', assignmentId, existing, updated);
      return updated;
    });
  }

  primary(
    offeringId: string,
    assignmentId: string,
    kind: AssignmentKind,
    responsibility: OfferingAssignmentResponsibility,
    actor: CatalogActor,
  ) {
    return this.db.write(async (tx) => {
      const parent = await this.assignmentAccess.parent(tx, offeringId, kind, actor, {
        permission: this.assignmentAccess.permission(responsibility),
        lock: true,
      });
      const existing = await this.assignmentAccess.assignment(tx, offeringId, assignmentId, responsibility);
      if (existing.status !== RecordStatus.ACTIVE)
        throw new ConflictException('Only an active assignment can be primary.');
      await this.assignmentAccess.eligibleEmployee(tx, existing.employeeId, parent.departmentId);
      const replacedPrimaryIds = await this.clearPrimary(tx, offeringId, responsibility, actor.sub, assignmentId);
      const updated = existing.isPrimary
        ? existing
        : await tx.offeringEmployee.update({
            where: { id: assignmentId },
            data: { isPrimary: true, updatedById: actor.sub },
          });
      await this.db.history(tx, actor, AuditAction.UPDATE, 'OFFERING_EMPLOYEE', assignmentId, existing, { ...updated, replacedPrimaryIds });
      return updated;
    });
  }

  archiveOrRestore(
    offeringId: string,
    assignmentId: string,
    kind: AssignmentKind,
    responsibility: OfferingAssignmentResponsibility,
    restore: boolean,
    actor: CatalogActor,
  ) {
    return this.db.write(async (tx) => {
      const parent = await this.assignmentAccess.parent(tx, offeringId, kind, actor, {
        permission: this.assignmentAccess.permission(responsibility),
        extra: restore ? p.restore : p.archive,
        history: restore,
        lock: true,
      });
      const existing = await this.assignmentAccess.assignment(tx, offeringId, assignmentId, responsibility, restore);
      if (restore) {
        if (parent.deletedAt)
          throw new ConflictException('Restore the parent offering before restoring its assignments.');
        await this.assignmentAccess.eligibleEmployee(tx, existing.employeeId, parent.departmentId);
        const duplicate = await tx.offeringEmployee.count({
          where: { offeringId, employeeId: existing.employeeId, responsibility, deletedAt: null },
        });
        if (duplicate) throw new ConflictException('A current assignment already exists.');
        if (existing.isPrimary) {
          const primary = await tx.offeringEmployee.count({
            where: { offeringId, responsibility, isPrimary: true, deletedAt: null },
          });
          if (primary) throw new ConflictException('A current primary assignment already exists.');
        }
      }
      const updated = await tx.offeringEmployee.update({
        where: { id: assignmentId },
        data: restore
          ? { deletedAt: null, deletedById: null, updatedById: actor.sub }
          : { deletedAt: new Date(), deletedById: actor.sub, updatedById: actor.sub },
      });
      await this.db.history(tx, actor, restore ? AuditAction.RESTORE : AuditAction.DELETE, 'OFFERING_EMPLOYEE', assignmentId, existing, updated);
      return updated;
    });
  }
}
