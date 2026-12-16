import { ConflictException, Injectable } from '@nestjs/common';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { PaymentAccessService } from './payment-access.service';
import { pp } from '../repositories/payment-audit.repository';
import { methodKindFromSettings } from '../utils/payment-values.util';

@Injectable()
export class PaymentPartiesService {
  constructor(private readonly access: PaymentAccessService) {}

  async resolveInputs(tx: Tx, actor: Actor, params: {
    clientId: string;
    paymentMethodId: string;
    bankAccountId?: unknown;
    agreementId?: unknown;
    advanceRequestId?: unknown;
    permission?: string;
  }) {
    const perm = params.permission ?? pp.record;
    const client = await this.access.destinationClient(tx, actor, idText(params.clientId), perm);
    const [method, bankAccount, agreement, advanceRequest, profile] = await Promise.all([
      tx.paymentMethod.findUnique({ where: { id: idText(params.paymentMethodId) } }),
      params.bankAccountId ? tx.organizationBankAccount.findUnique({ where: { id: idText(params.bankAccountId) } }) : null,
      params.agreementId ? this.access.agreementInScope(tx, actor, idText(params.agreementId), perm) : null,
      params.advanceRequestId ? this.access.invoiceInScope(tx, actor, idText(params.advanceRequestId), perm) : null,
      tx.organizationProfile.findUnique({
        where: { id: 1 },
        select: {
          displayName: true,
          legalName: true,
          gstin: true,
          supplierState: true,
          authorizedContact: true,
          authorizedRole: true,
          addresses: { where: { kind: 'REGISTERED' }, select: { line1: true, line2: true, city: true, region: true, postalCode: true, country: true } },
        },
      }),
    ]);

    if (!method || method.status !== 'ACTIVE') {
      throw new ConflictException('Choose an active configured payment method.');
    }
    if (params.bankAccountId && (!bankAccount || bankAccount.status !== 'ACTIVE')) {
      throw new ConflictException('Choose an active organization bank account.');
    }
    if (agreement && agreement.clientId !== client.id) {
      throw new ConflictException('Commercial agreement does not belong to this Client.');
    }
    if (advanceRequest && (advanceRequest.clientId !== client.id || advanceRequest.kind !== 'ADVANCE_REQUEST' || advanceRequest.status !== 'ISSUED')) {
      throw new ConflictException('Advance request must be an issued Advance Payment Request belonging to this Client.');
    }
    const clientFull = await tx.client.findUniqueOrThrow({
      where: { id: client.id },
      select: {
        id: true,
        displayName: true,
        legalName: true,
        individualName: true,
        gstin: true,
        email: true,
        phone: true,
        addresses: {
          where: { deletedAt: null, status: 'ACTIVE', billing: true },
          orderBy: [{ defaultBilling: 'desc' }, { createdAt: 'asc' }],
          select: { id: true, line1: true, line2: true, city: true, state: true, postalCode: true, country: true },
          take: 1,
        },
      },
    });
    if (!profile) throw new ConflictException('Configure Organization Settings before recording payments.');

    const methodKind = methodKindFromSettings(method.code, method.name);
    const agreementName = agreement ? string(record(agreement.snapshot).title) || `${agreement.source} (${agreement.originKey})` : null;
    return {
      client: clientFull,
      method,
      methodKind,
      bankAccount,
      agreement,
      agreementName,
      advanceRequest,
      organization: profile,
    };
  }
}
