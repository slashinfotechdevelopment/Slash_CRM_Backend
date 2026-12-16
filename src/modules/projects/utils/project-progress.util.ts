import type { Prisma } from '../../../generated/prisma/client';
import { D } from '../../quotations/utils/quotation-calculation.util';

export function weightedMilestoneProgress(milestones: { weight: Prisma.Decimal; progress: number }[]) {
  return milestones.reduce((value, milestone) => value.plus(D(milestone.weight).mul(milestone.progress)), D())
    .div(100).clamp(0, 100).toDecimalPlaces(0).toNumber();
}
