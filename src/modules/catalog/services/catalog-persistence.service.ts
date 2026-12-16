import { ConflictException, Injectable } from '@nestjs/common';
import { AuditService } from '../../../common/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import { Prisma } from '../../../generated/prisma/client';
import type { AuditAction } from '../../../generated/prisma/enums';
import type { CatalogActor } from './catalog-access.service';
import type { CatalogPageDto } from '../dto/catalog.dto';

@Injectable()
export class CatalogPersistenceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  read<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.prisma.$transaction(work, {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  async write<T>(work: (tx: Prisma.TransactionClient) => Promise<T>, domain = 'Catalog') {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(work, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === 'P2002')
            throw new ConflictException(
              domain === 'Client' ? 'A client uniqueness rule was violated (GSTIN, login, or assignment slot).' :
                'A ' + domain.toLowerCase() + ' uniqueness rule was violated.',
            );
          const lockConflict =
            error.code === 'P2034' ||
            (error.code === 'P2010' &&
              ['1205', '1213'].includes(String(error.meta?.code)));
          if (lockConflict && attempt < 3) continue;
          if (lockConflict)
            throw new ConflictException(
              domain + ' data changed concurrently. Retry the operation.',
            );
        }
        throw error;
      }
    }
  }

  async history(
    tx: Prisma.TransactionClient,
    actor: CatalogActor,
    action: AuditAction,
    entityType: string,
    entityId: string,
    before?: object,
    after?: object,
  ) {
    await tx.auditLog.create({
      data: {
        actorUserId: actor.sub,
        action,
        module: 'catalog',
        entityType,
        entityId,
        oldValues: before ? this.audit.sanitizeData(before) : undefined,
        newValues: after ? this.audit.sanitizeData(after) : undefined,
      },
    });
  }
}

export function catalogPage<T>(
  items: T[],
  total: number,
  query: CatalogPageDto,
) {
  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}
