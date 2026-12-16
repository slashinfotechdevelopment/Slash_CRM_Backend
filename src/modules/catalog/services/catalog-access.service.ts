import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import {
  DataScope,
  PermissionEffect,
  RecordStatus,
} from '../../../generated/prisma/enums';
import type { JwtPayload } from '../../auth/types/auth-session.types';

export const catalogPermissions = {
  view: 'catalog.view',
  select: 'catalog.select',
  categories: 'catalog.manage_categories',
  technologies: 'catalog.manage_technologies',
  development: 'catalog.manage_development',
  courses: 'catalog.manage_courses',
  coursePlans: 'catalog.manage_course_plans',
  courseSyllabus: 'catalog.manage_course_syllabus',
  internships: 'catalog.manage_internships',
  internshipPlans: 'catalog.manage_internship_plans',
  media: 'catalog.manage_media',
  assignTrainers: 'catalog.assign_trainers',
  assignMentors: 'catalog.assign_mentors',
  archive: 'catalog.archive',
  restore: 'catalog.restore',
  archivedView: 'catalog.view_archived',
} as const;

export type CatalogActor = Pick<JwtPayload, 'sub' | 'userType'>;

export interface CatalogGrant {
  actorId: string;
  scopes: DataScope[];
  departmentIds: string[];
}

@Injectable()
export class CatalogAccessService {
  async resolve(
    tx: Prisma.TransactionClient,
    actor: CatalogActor,
    code: string,
    domain: 'catalog' | 'clients' | 'deals' | 'execution' = 'catalog',
  ): Promise<CatalogGrant> {
    const label = domain === 'catalog' ? 'Catalog' : domain === 'clients' ? 'Client' : domain === 'deals' ? 'Deal' : 'Execution';
    if (actor?.sub && actor.userType === 'SUPER_ADMIN') {
      return { actorId: actor.sub, scopes: [DataScope.ALL], departmentIds: [] };
    }
    if (!actor?.sub || actor.userType !== 'EMPLOYEE') {
      throw new ForbiddenException(
        label + ' access requires an eligible staff account.',
      );
    }

    const permission = { code, status: RecordStatus.ACTIVE };
    const direct = await tx.userPermission.findFirst({
      where: { userId: actor.sub, permission },
      select: { effect: true, dataScope: true },
    });
    if (direct?.effect === PermissionEffect.DENY) {
      throw new ForbiddenException('Insufficient ' + label.toLowerCase() + ' permissions.');
    }

    let scopes: DataScope[];
    if (direct?.effect === PermissionEffect.ALLOW && direct.dataScope) {
      scopes = [direct.dataScope];
    } else {
      const grants = await tx.rolePermission.findMany({
        where: {
          permission,
          role: {
            status: RecordStatus.ACTIVE,
            deletedAt: null,
            users: { some: { userId: actor.sub } },
          },
        },
        select: { dataScope: true },
      });
      scopes = [...new Set(grants.map((grant) => grant.dataScope))];
    }
    if (!scopes.length) {
      throw new ForbiddenException(
        'Insufficient ' + label.toLowerCase() + ' permissions or data scope.',
      );
    }

    const needsDepartments =
      !scopes.includes(DataScope.ALL) &&
      scopes.some(
        (scope) => scope === DataScope.OWN || scope === DataScope.DEPARTMENT ||
          (domain !== 'catalog' && scope === DataScope.ASSIGNED),
      );
    const memberships = needsDepartments
      ? await tx.userDepartment.findMany({
          where: {
            userId: actor.sub,
            department: { deletedAt: null, status: RecordStatus.ACTIVE },
          },
          select: { departmentId: true },
        })
      : [];
    return {
      actorId: actor.sub,
      scopes,
      departmentIds: memberships.map(({ departmentId }) => departmentId),
    };
  }

  masterWhere(grant: CatalogGrant) {
    if (grant.scopes.includes(DataScope.ALL)) return {};
    if (grant.scopes.includes(DataScope.OWN))
      return { createdById: grant.actorId };
    return { OR: [] };
  }

  offeringWhere(grant: CatalogGrant): Prisma.ServiceOfferingWhereInput {
    if (grant.scopes.includes(DataScope.ALL)) return {};
    const filters: Prisma.ServiceOfferingWhereInput[] = [];
    if (grant.scopes.includes(DataScope.OWN))
      filters.push({ createdById: grant.actorId });
    if (grant.scopes.includes(DataScope.DEPARTMENT)) {
      filters.push({ departmentId: { in: grant.departmentIds } });
    }
    return { OR: filters };
  }

  departmentWhere(grant: CatalogGrant): Prisma.DepartmentWhereInput {
    return grant.scopes.includes(DataScope.ALL)
      ? {}
      : { id: { in: grant.departmentIds } };
  }

  assertMasterCreate(grant: CatalogGrant) {
    if (
      !grant.scopes.some(
        (scope) => scope === DataScope.ALL || scope === DataScope.OWN,
      )
    ) {
      throw new ForbiddenException(
        'This data scope cannot create catalog master records.',
      );
    }
  }

  assertDepartment(grant: CatalogGrant, departmentId: string) {
    if (
      !grant.scopes.includes(DataScope.ALL) &&
      !grant.departmentIds.includes(departmentId)
    ) {
      throw new ForbiddenException(
        'The destination department is outside your catalog scope.',
      );
    }
  }
}
