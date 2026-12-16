import { pageNumbers } from '../utils/settings-input.util';
import { settingsPermissions as p } from '../constants/settings-permissions.constants';
import { SettingsStoreService, type Actor } from './settings-store.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class SettingsAuditService {
  constructor(
    private readonly store: SettingsStoreService,
  ) {}

  audit(actor: Actor, page?: string, limit?: string) {
    const { page: number, size, skip } = pageNumbers(page, limit);
    const where = { module: 'settings' };
    return this.store.read(actor, p.auditView, async tx => ({
      items: await tx.auditLog.findMany({ where, skip, take: size, select: {
        id: true, actorUserId: true, entityType: true, entityId: true, createdAt: true, action: true, newValues: true,
      }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
      total: await tx.auditLog.count({ where }), page: number, limit: size,
    }));
  }
}
