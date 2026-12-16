import type { Prisma } from '../../../generated/prisma/client';

export function leadStatusTotals(tx: Prisma.TransactionClient, where: Prisma.LeadWhereInput) {
  return Promise.all([
    tx.lead.groupBy({
      by: ['status'],
      where,
      _count: { _all: true, assignedToId: true },
    }),
    tx.lead.aggregate({ where, _sum: { estimatedValue: true } }),
  ]);
}

export function leadStageTotals(
  tx: Prisma.TransactionClient,
  scope: Prisma.LeadWhereInput,
  stageIds: string[],
) {
  return tx.lead.groupBy({
    by: ['pipelineStageId'],
    where: { AND: [scope, { deletedAt: null, pipelineStageId: { in: stageIds } }] },
    _count: { _all: true },
    _sum: { estimatedValue: true },
  });
}
