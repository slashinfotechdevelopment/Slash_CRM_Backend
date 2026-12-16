import { Injectable } from '@nestjs/common';
import { AuditService } from '../../../common/audit/audit.service';
import type { AuditAction } from '../../../generated/prisma/enums';
import { CatalogPersistenceService } from '../../catalog/services/catalog-persistence.service';
import type { ClientActor, Tx } from './client-access.service';

@Injectable()
export class ClientPersistenceService {
  constructor(private readonly transactions: CatalogPersistenceService, private readonly audit: AuditService) {}

  read<T>(work: (tx: Tx) => Promise<T>) {
    return this.transactions.read(work);
  }

  write<T>(work: (tx: Tx) => Promise<T>) {
    return this.transactions.write(work, 'Client');
  }

  async record(tx: Tx, actor: ClientActor, clientId: string, action: AuditAction,
    entityType: string, entityId: string, before?: object, after?: object,
    manual?: { type: string; description: string }) {
    await tx.auditLog.create({ data: {
      actorUserId: actor.sub, module: 'clients', action, entityType, entityId,
      oldValues: before ? this.audit.sanitizeData(before) : undefined,
      newValues: after ? this.audit.sanitizeData(after) : undefined,
    } });
    return tx.activityLog.create({ data: {
      actorUserId: actor.sub, module: 'clients', entityType: 'CLIENT', entityId: clientId,
      action: manual?.type ?? action, description: manual?.description ?? entityType + ' ' + action.toLowerCase(),
    }, select: { id: true, action: true, description: true, createdAt: true } });
  }
}
