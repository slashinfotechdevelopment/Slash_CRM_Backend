import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { RecordStatus } from '../../../generated/prisma/enums';
import type { CatalogActor } from './catalog-access.service';
import {
  assignmentEmployeeSelect,
  CatalogAssignmentAccessService,
  type AssignmentKind,
} from './catalog-assignment-access.service';
import { CatalogPersistenceService, catalogPage } from './catalog-persistence.service';
import type {
  AssignmentQueryDto,
  EligibleEmployeeQueryDto,
} from '../dto/catalog-assignments.dto';

@Injectable()
export class CatalogAssignmentQueriesService {
  constructor(
    private readonly db: CatalogPersistenceService,
    private readonly assignmentAccess: CatalogAssignmentAccessService,
  ) {}

  private currentEligibility(
    employee: {
      status: RecordStatus;
      deletedAt: Date | null;
      userType: { code: string; status: RecordStatus } | null;
      employeeProfile: unknown;
      departments: Array<{
        department: { status: RecordStatus; deletedAt: Date | null };
      }>;
    },
  ) {
    return Boolean(
      employee.status === RecordStatus.ACTIVE &&
        !employee.deletedAt &&
        employee.userType?.code === 'EMPLOYEE' &&
        employee.userType.status === RecordStatus.ACTIVE &&
        employee.employeeProfile &&
        employee.departments.some(
          ({ department }) =>
            department.status === RecordStatus.ACTIVE && !department.deletedAt,
        ),
    );
  }

  private employeeSummary(employee: {
    id: string;
    userCode: string;
    name: string;
    departments: Array<{
      department: { id: string; code: string; name: string };
    }>;
  }) {
    return {
      id: employee.id,
      code: employee.userCode,
      name: employee.name,
      department: employee.departments[0]?.department,
    };
  }

  list(
    offeringId: string,
    kind: AssignmentKind,
    query: AssignmentQueryDto,
    actor: CatalogActor,
    history = false,
  ) {
    return this.db.read(async (tx) => {
      const parent = await this.assignmentAccess.parent(
        tx,
        offeringId,
        kind,
        actor,
        { history },
      );
      const where: Prisma.OfferingEmployeeWhereInput = {
        offeringId,
        deletedAt: history ? (parent.deletedAt ? undefined : { not: null }) : null,
        responsibility: query.responsibility,
        status: query.status,
        OR: query.search
          ? [
              { employee: { name: { contains: query.search } } },
              { employee: { userCode: { contains: query.search } } },
            ]
          : undefined,
      };
      const items = await tx.offeringEmployee.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [
          { responsibility: 'asc' },
          { isPrimary: 'desc' },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
        include: {
          employee: { select: assignmentEmployeeSelect(parent.departmentId) },
        },
      });
      return catalogPage(
        items.map((item) => ({
          ...item,
          employee: this.employeeSummary(item.employee),
          currentlyEligible: this.currentEligibility(item.employee),
        })),
        await tx.offeringEmployee.count({ where }),
        query,
      );
    });
  }

  eligible(
    offeringId: string,
    kind: AssignmentKind,
    query: EligibleEmployeeQueryDto,
    actor: CatalogActor,
  ) {
    return this.db.read(async (tx) => {
      const permission = this.assignmentAccess.permission(query.responsibility);
      const parent = await this.assignmentAccess.parent(
        tx,
        offeringId,
        kind,
        actor,
        { permission },
      );
      const where: Prisma.UserWhereInput = {
        status: RecordStatus.ACTIVE,
        deletedAt: null,
        userType: { code: 'EMPLOYEE', status: RecordStatus.ACTIVE },
        employeeProfile: { isNot: null },
        departments: {
          some: {
            departmentId: parent.departmentId,
            department: { status: RecordStatus.ACTIVE, deletedAt: null },
          },
        },
        offeringAssignments: {
          none: {
            offeringId,
            responsibility: query.responsibility,
            deletedAt: null,
          },
        },
        OR: query.search
          ? [
              { name: { contains: query.search } },
              { userCode: { contains: query.search } },
            ]
          : undefined,
      };
      const items = await tx.user.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ name: 'asc' }, { userCode: 'asc' }, { id: 'asc' }],
        select: assignmentEmployeeSelect(parent.departmentId),
      });
      return catalogPage(
        items.map((employee) => this.employeeSummary(employee)),
        await tx.user.count({ where }),
        query,
      );
    });
  }
}
