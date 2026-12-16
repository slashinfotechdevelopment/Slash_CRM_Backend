import type { Prisma, TrainingEnrollment } from '../../../generated/prisma/client';

type CommercialSource = Pick<TrainingEnrollment, 'source' | 'clientId' | 'acceptanceId' | 'acceptanceLine' | 'dealRevenueId'> & { id?: string };

export function trainingPaymentAgreement(source: CommercialSource): {
  agreementWhere: Prisma.BillingAgreementWhereInput;
  agreementLineKey: string;
} {
  const clientId = source.clientId;
  if (source.source === 'ACCEPTED_QUOTATION' && source.acceptanceId && source.acceptanceLine) {
    return {
      agreementWhere: { source: 'QUOTATION', acceptanceId: source.acceptanceId, clientId },
      agreementLineKey: source.acceptanceLine,
    };
  }
  if (source.source === 'DEAL' && source.dealRevenueId) {
    return { agreementWhere: { source: 'DEAL', dealId: source.dealRevenueId, clientId }, agreementLineKey: 'DIRECT' };
  }
  return {
    agreementWhere: source.source === 'DIRECT' && source.id
      ? { source: 'ENROLLMENT', enrollmentId: source.id, clientId } : { id: '__no_agreement__' },
    agreementLineKey: 'DIRECT',
  };
}
