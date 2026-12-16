import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { catalogPage } from '../../catalog/services/catalog-persistence.service';
import type { CatalogPageDto } from '../../catalog/dto/catalog.dto';
import { ClientAccessService, type ClientActor, employeeFilter, userLabel } from './client-access.service';
import { clientPermissions as p } from '../constants/client-permissions.constants';
import { ClientPersistenceService } from './client-persistence.service';
import { pageArguments } from './client.service';

@Injectable()
export class ClientRelationshipsService {
  constructor(private readonly db: ClientPersistenceService, private readonly access: ClientAccessService) {}

  lookup(actor: ClientActor, clientId: string, query: CatalogPageDto) {
    return this.db.read(async tx => {
      const client = await this.access.parent(tx, actor, clientId, p.assign);
      const where: Prisma.UserWhereInput = {
        AND: [employeeFilter(client.departmentId)],
        OR: query.search ? [{ name: { contains: query.search } }, { userCode: { contains: query.search } }] : undefined,
      };
      return catalogPage(await tx.user.findMany({
        where, ...pageArguments(query), select: userLabel, orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }), await tx.user.count({ where }), query);
    });
  }
}
