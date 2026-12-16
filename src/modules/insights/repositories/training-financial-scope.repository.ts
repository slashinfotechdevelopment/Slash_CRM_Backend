import type { Prisma } from '../../../generated/prisma/client';
import { trainingPermissions as p } from '../../training/constants/training-permissions.constants';
import { points } from '../types/insight-contract.types';
import type { QueryContext } from '../utils/insight-query.util';
import { batches } from './execution-scope.repository';

export async function financialTrainingEnrollment(c: QueryContext, kind: 'COURSE' | 'INTERNSHIP', stipend = false) {
  const batch = await batches(c, kind, stipend ? p.stipend_view : p.commercial);
  return { placements: { some: { activeSlot: 1, batch } },
    clientId: c.filters.client,
    client: c.filters.client ? await c.access.client(c.tx, c.actor) : undefined,
    financialType: stipend ? 'STIPEND_BASED' : undefined,
  } satisfies Prisma.TrainingEnrollmentWhereInput;
}

export async function trainingFeeSummary(c: QueryContext, where: Prisma.TrainingEnrollmentWhereInput) {
  const groups = await c.tx.trainingEnrollment.groupBy({ where, by: ['financialType', 'currency'], _count: true, _sum: { total: true } });
  return { total: groups.reduce((sum, row) => sum + row._count, 0), summary: groups.flatMap(row => {
    const label = row.financialType ?? 'Course';
    const count = points({ [label]: row._count });
    return row.financialType === 'FREE' || row.financialType === 'STIPEND_BASED' ? count :
      [...count, { label: label + ' contractual fee', value: row._sum.total?.toFixed(2) ?? null, unit: row.currency }];
  }) };
}
