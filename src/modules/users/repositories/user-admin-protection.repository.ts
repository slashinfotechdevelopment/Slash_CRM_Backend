import type { Prisma } from '../../../generated/prisma/client';
import { Injectable, BadRequestException } from '@nestjs/common';
import { RecordStatus } from '../../../generated/prisma/enums';

@Injectable()
export class UserAdminProtectionRepository {
  /**
   * Concurrency-safe check to prevent deleting or deactivating the last active Super Admin.
   * Acquires an exclusive row lock on the SUPER_ADMIN user type record within the active transaction
   * to serialize concurrent modification requests.
   */
  async assertNotLastActiveSuperAdmin(tx: Prisma.TransactionClient, targetUserId: string, actionName: string): Promise<void> {
    // 1. Lock the SUPER_ADMIN user_types row to serialize concurrent checks
    await tx.userType.update({
      where: { code: 'SUPER_ADMIN' },
      data: { updatedAt: new Date() },
    });

    // 2. Count active, non-deleted Super Admins within the locked transaction
    // In MySQL InnoDB, a locking read (FOR UPDATE) is required to bypass REPEATABLE READ snapshot isolation
    // and acquire exclusive locks on all active Super Admin rows.
    let activeSuperAdminCount: number;
    if (typeof tx.$queryRawUnsafe === 'function') {
      const activeSuperAdmins = await tx.$queryRawUnsafe(
        `SELECT u.id 
         FROM users u 
         JOIN user_types ut ON u.user_type_id = ut.id 
         WHERE ut.code = 'SUPER_ADMIN' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL 
         FOR UPDATE`,
      );
      activeSuperAdminCount = Array.isArray(activeSuperAdmins)
        ? activeSuperAdmins.length
        : 0;
    } else {
      activeSuperAdminCount = await tx.user.count({
        where: {
          userType: { code: 'SUPER_ADMIN' },
          status: RecordStatus.ACTIVE,
          deletedAt: null,
        },
      });
    }

    if (activeSuperAdminCount <= 1) {
      throw new BadRequestException(
        `Cannot ${actionName} the last active Super Admin account. System must retain at least one operational Super Administrator.`,
      );
    }
  }
}
