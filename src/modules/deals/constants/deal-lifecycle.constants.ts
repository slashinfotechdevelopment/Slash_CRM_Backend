import type { DealStatus } from '../../../generated/prisma/enums';

export const excludedCommercialDealStatuses: Record<'proposal' | 'quotation', DealStatus[]> = {
  proposal: ['CANCELLED'],
  quotation: ['CANCELLED', 'COMPLETED'],
};
