import { ConflictException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import type { LeadStatus } from '../../../generated/prisma/enums';
import type { PrismaService } from '../../../database/prisma.service';
import type { LeadClassificationDto } from '../dto/lead-classification.dto';

export const leadConflictMessage = 'An enquiry already exists with normalized phone and a conflicting selection. Review the selection or contact your administrator.';
export const enquiryScope = (refs: LeadClassificationDto, status: LeadStatus = 'NEW') => {
  if (!refs.serviceCategoryId) return 'UNCLASSIFIED';
  if (status === 'LOST' || status === 'UNQUALIFIED' || status === 'CONVERTED') return null;
  return refs.serviceOfferingId ? 'O:' + refs.serviceOfferingId : 'C:' + refs.serviceCategoryId;
};

export function isEnquiryConflict(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return false;
  // The connector reports named indexes or column metadata depending on the engine version.
  const detail = error.message + JSON.stringify(error.meta ?? {});
  return /uq_lead_phone_enquiry_scope|uq_active_lead_normalized_phone|enquiry_scope|enquiryScope|normalized_phone|normalizedPhone/i.test(detail);
}

export async function leadTransaction<T>(prisma: PrismaService, work: (tx: Prisma.TransactionClient) => Promise<T>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (isEnquiryConflict(error)) throw new ConflictException(leadConflictMessage);
      const race = error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2034' || (error.code === 'P2010' && ['1205', '1213'].includes(String(error.meta?.code))));
      if (!race) throw error;
      if (attempt >= 3) throw new ConflictException('The enquiry changed concurrently. Retry the operation.');
    }
  }
}

export async function withEnquiryConflict<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    if (isEnquiryConflict(error)) throw new ConflictException(leadConflictMessage);
    throw error;
  }
}

export function lockLead(tx: Prisma.TransactionClient, id: string) {
  return tx.$queryRaw`SELECT id FROM leads WHERE id = ${id} FOR UPDATE`;
}
