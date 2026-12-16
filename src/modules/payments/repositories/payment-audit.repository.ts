import type { Prisma } from '../../../generated/prisma/client';
import type { Actor, Tx } from '../../settings/services/settings-store.service';

export const pp = {
  view: 'payments.view',
  record: 'payments.record',
  verify: 'payments.verify',
  approve: 'payments.approve',
  confirm: 'payments.confirm',
  allocate: 'payments.allocate',
  refund: 'payments.refund',
  reverse: 'payments.reverse',
  reconcile: 'payments.reconcile',
  disburseStipend: 'payments.disburse_stipend',
  periods: 'payments.periods',
  reports: 'payments.reports',
  export: 'payments.export',
  remind: 'payments.remind',
  configure: 'payments.configure',
  overrideRestriction: 'payments.override_restriction',
} as const;

export function paymentAudit(
  tx: Tx,
  actor: Actor | { sub: string },
  entityType: string,
  entityId: string,
  event: string,
  data: Prisma.InputJsonObject = {},
) {
  return tx.auditLog.create({
    data: {
      module: 'payments',
      actorUserId: actor.sub,
      entityType,
      entityId,
      action: 'UPDATE',
      newValues: { event, ...data },
    },
  });
}
