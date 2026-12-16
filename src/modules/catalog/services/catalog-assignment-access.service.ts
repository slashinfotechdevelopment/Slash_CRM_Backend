import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import {
  OfferingAssignmentResponsibility,
  OfferingType,
  RecordStatus,
} from '../../../generated/prisma/enums';
import {
  CatalogAccessService,
  catalogPermissions as p,
  type CatalogActor,
  type CatalogGrant,
} from './catalog-access.service';

export type AssignmentKind = 'courses' | 'internships';

export const assignmentEmployeeSelect = (departmentId: string) =>
  ({
    id: true,
    userCode: true,
    name: true,
    status: true,
    deletedAt: true,
    userType: { select: { code: true, status: true } },
    employeeProfile: { select: { id: true } },
    departments: {
      where: { departmentId },
      select: {
        departmentId: true,
        department: {
          select: {
            id: true,
            code: true,
            name: true,
            status: true,
            deletedAt: true,
          },
        },
      },
    },
  }) satisfies Prisma.UserSelect;

@Injectable()
export class CatalogAssignmentAccessService {
  constructor(private readonly access: CatalogAccessService) {}

  type(kind: AssignmentKind) {
    return kind === 'courses' ? OfferingType.COURSE : OfferingType.INTERNSHIP;
  }

  responsibility(value: string) {
    if (value === 'trainers') return OfferingAssignmentResponsibility.TRAINER;
    if (value === 'mentors') return OfferingAssignmentResponsibility.MENTOR;
    throw new NotFoundException('Assignment responsibility not found.');
  }

  permission(responsibility: OfferingAssignmentResponsibility) {
    return responsibility === OfferingAssignmentResponsibility.TRAINER
      ? p.assignTrainers
      : p.assignMentors;
  }

  private where(grants: CatalogGrant[]) {
    return grants.map((grant) => this.access.offeringWhere(grant));
  }

  async parent(
    tx: Prisma.TransactionClient,
    offeringId: string,
    kind: AssignmentKind,
    actor: CatalogActor,
    options: {
      permission?: string;
      extra?: string;
      history?: boolean;
      lock?: boolean;
    } = {},
  ) {
    if (options.lock) {
      await tx.$queryRaw`SELECT id FROM service_offerings WHERE id = ${offeringId} FOR UPDATE`;
    }
    const grants = [await this.access.resolve(tx, actor, p.view)];
    if (options.permission)
      grants.push(await this.access.resolve(tx, actor, options.permission));
    if (options.extra)
      grants.push(await this.access.resolve(tx, actor, options.extra));
    if (options.history)
      grants.push(await this.access.resolve(tx, actor, p.archivedView));
    const parent = await tx.serviceOffering.findFirst({
      where: {
        id: offeringId,
        type: this.type(kind),
        deletedAt: options.history ? undefined : null,
        [kind === 'courses' ? 'course' : 'internship']: { isNot: null },
        AND: this.where(grants),
      },
      select: {
        id: true,
        code: true,
        title: true,
        type: true,
        status: true,
        departmentId: true,
        deletedAt: true,
      },
    });
    if (!parent) throw new NotFoundException('Catalog offering not found.');
    return parent;
  }

  async eligibleEmployee(
    tx: Prisma.TransactionClient,
    employeeId: string,
    departmentId: string,
  ) {
    const employee = await tx.user.findFirst({
      where: {
        id: employeeId,
        status: RecordStatus.ACTIVE,
        deletedAt: null,
        userType: { code: 'EMPLOYEE', status: RecordStatus.ACTIVE },
        employeeProfile: { isNot: null },
        departments: {
          some: {
            departmentId,
            department: { status: RecordStatus.ACTIVE, deletedAt: null },
          },
        },
      },
      select: assignmentEmployeeSelect(departmentId),
    });
    if (!employee)
      throw new BadRequestException(
        'Employee must be active, unarchived, and explicitly assigned to the offering department.',
      );
    return employee;
  }

  async assignment(
    tx: Prisma.TransactionClient,
    offeringId: string,
    assignmentId: string,
    responsibility: OfferingAssignmentResponsibility,
    archived = false,
  ) {
    const assignment = await tx.offeringEmployee.findFirst({
      where: {
        id: assignmentId,
        offeringId,
        responsibility,
        deletedAt: archived ? { not: null } : null,
      },
    });
    if (!assignment) throw new NotFoundException('Assignment not found.');
    return assignment;
  }
}
