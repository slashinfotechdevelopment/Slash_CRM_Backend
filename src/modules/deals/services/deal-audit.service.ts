import { Injectable } from '@nestjs/common';
import { AuditService } from '../../../common/audit/audit.service';
import type { AuditAction } from '../../../generated/prisma/enums';
import type { CatalogActor } from '../../catalog/services/catalog-access.service';
import type { Tx } from '../../clients/services/client-access.service';

@Injectable()
export class DealAuditService {
  constructor(private readonly audit: AuditService) {}

  async record(tx: Tx, actor: CatalogActor, id: string, action: AuditAction, event: string, before?: object, after?: object,
    entityType = 'DEAL') {
    await tx.auditLog.create({ data: {
      actorUserId: actor.sub, module: 'deals', entityType, entityId: id, action,
      oldValues: before && this.audit.sanitizeData(before),
      newValues: after && this.audit.sanitizeData(after),
    } });
    await tx.activityLog.create({ data: {
      actorUserId: actor.sub, module: 'deals', entityType: 'DEAL', entityId: id, action: event,
      description: event,
    } });
  }
}
