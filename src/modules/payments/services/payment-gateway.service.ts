import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { GatewayIntentStatus, GatewayMode } from '../../../generated/prisma/enums';
import { billingLock } from '../../billing/services/billing-access.service';
import { publicOrigin } from '../../commercial-engagement/services/document-links.service';
import { hash } from '../../commercial-documents/services/issued-documents.service';
import { record, string } from '../../commercial-documents/utils/document-projection.util';
import { QuotationTransactionsService } from '../../quotations/services/quotation-transactions.service';
import { choice, idText, object, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { PaymentAccessService, paymentLock } from './payment-access.service';
import { PaymentAllocationsService } from './payment-allocations.service';
import { razorpayAdapterContract } from '../types/payment-gateway.types';
import { paymentAudit, pp } from '../repositories/payment-audit.repository';
import { isSimulationEnvironmentPermitted, parsePolicyConfig } from './payment-policy.service';
import { D, fixed, json, money, operationDigest } from '../utils/payment-values.util';

const prohibitedFieldPattern = /(?:cardnumber|card_number|\bpan\b|\bcvv\b|\bcvc\b|expiry|upipin|upi_pin|\bmpin\b|\botp\b)/i;

@Injectable()
export class PaymentGatewayService {
  constructor(
    private readonly txs: QuotationTransactionsService,
    private readonly access: PaymentAccessService,
    private readonly allocations: PaymentAllocationsService,
  ) {}

  contract(actor?: Actor) {
    if (!actor) return razorpayAdapterContract;
    return this.txs.db.$transaction(async tx => {
      await this.access.requireGlobal(tx, actor, pp.view);
      return razorpayAdapterContract;
    });
  }

  listIntents(actor: Actor, invoiceId?: string) {
    return this.txs.db.$transaction(async tx => {
      await this.access.requireGlobal(tx, actor, pp.view);
      const invWhere = await this.access.invoiceWhere(tx, actor, pp.view);
      return tx.paymentGatewayIntent.findMany({
        where: { invoice: invWhere, ...(invoiceId ? { invoiceId: idText(invoiceId) } : {}) },
        include: {
          client: { select: { id: true, displayName: true } },
          invoice: { select: { id: true, number: true, kind: true, status: true } },
          attempts: { orderBy: { attemptNumber: 'asc' } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    });
  }

  createDemoIntent(actor: Actor, input: unknown) {
    if (!isSimulationEnvironmentPermitted()) {
      throw new ConflictException('Demo gateway simulation is strictly disabled outside explicit development and test environments.');
    }
    const body = object(input, ['idempotencyKey', 'invoiceId', 'amount', 'expiresHours']);
    const idempotencyKey = operationDigest(body.idempotencyKey, 'gateway intent key');
    const invoiceId = idText(body.invoiceId);
    const hours = Math.min(Math.max(Number(body.expiresHours ?? 24), 1), 168);

    return this.txs.write(async tx => {
      await billingLock(tx);
      await paymentLock(tx);
      const pol = parsePolicyConfig((await tx.paymentPolicy.findUniqueOrThrow({ where: { id: 1 } })).configuration);
      if (!pol.gateway.simulationEnabled || !isSimulationEnvironmentPermitted()) {
        throw new ConflictException('Demo gateway simulation is disabled or blocked in the current runtime environment.');
      }

      const invoice = await this.access.invoiceInScope(tx, actor, invoiceId, pp.record);
      if (invoice.status !== 'ISSUED' || !['INVOICE', 'BILL_OF_SUPPLY', 'ADVANCE_REQUEST', 'DEBIT_NOTE'].includes(invoice.kind)) {
        throw new ConflictException('Demo checkout links can only be prepared for issued billing documents.');
      }
      const maxAmt = await this.payableCeiling(tx, invoice);
      if (maxAmt.lte(0)) throw new ConflictException('This document has no remaining payable balance.');
      const amount = body.amount !== undefined ? money(body.amount, 'checkout amount') : maxAmt;
      if (amount.lte(0) || amount.gt(maxAmt)) {
        throw new ConflictException(`Demo checkout amount must be between 0.01 and INR ${fixed(maxAmt)}.`);
      }

      const existing = await tx.paymentGatewayIntent.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.invoiceId !== invoice.id || !D(existing.amount).eq(amount)) {
          throw new ConflictException('Gateway idempotency key was already used with different document or amount.');
        }
        return { intent: existing, simulatedNotice: 'SIMULATED GATEWAY ONLY - Does not create real CRM payments, receipts or GST vouchers.' };
      }

      const rawToken = randomBytes(32).toString('base64url');
      const tokenDigest = hash(rawToken);

      const intent = await tx.paymentGatewayIntent.create({
        data: {
          clientId: invoice.clientId,
          invoiceId: invoice.id,
          provider: pol.gateway.provider === 'NONE' ? 'DEMO_SIMULATOR' : pol.gateway.provider,
          mode: GatewayMode.SIMULATED,
          status: GatewayIntentStatus.CREATED,
          amount: fixed(amount),
          currency: 'INR',
          idempotencyKey,
          providerOrderRef: tokenDigest,
          expiresAt: new Date(Date.now() + hours * 3600_000),
        },
      });
      await paymentAudit(tx, actor, 'PaymentGatewayIntent', intent.id, 'CREATE_DEMO_INTENT', {
        invoiceId: invoice.id,
        amount: fixed(amount),
        isSimulated: true,
      });
      return {
        intent,
        checkoutUrl: `${publicOrigin()}/public/billing/checkout/${rawToken}`,
        simulatedNotice: 'SIMULATED GATEWAY ONLY - Strictly isolated from real CRM ledger, receipts and GST vouchers.',
      };
    });
  }

  revokeDemoIntent(actor: Actor, rawIntentId: string) {
    const id = idText(rawIntentId);
    return this.txs.write(async tx => {
      await paymentLock(tx);
      const invWhere = await this.access.invoiceWhere(tx, actor, pp.record);
      const intent = await tx.paymentGatewayIntent.findFirst({ where: { id, invoice: invWhere } });
      if (!intent) throw new NotFoundException('Demo checkout intent not found.');
      if (intent.status === GatewayIntentStatus.SUCCEEDED_SIMULATED) {
        throw new ConflictException('Completed checkout intents cannot be revoked.');
      }
      const updated = await tx.paymentGatewayIntent.update({ where: { id }, data: { status: GatewayIntentStatus.EXPIRED } });
      await paymentAudit(tx, actor, 'PaymentGatewayIntent', id, 'REVOKE_DEMO_INTENT', {});
      return updated;
    });
  }

  publicView(rawToken: unknown) {
    if (!isSimulationEnvironmentPermitted()) {
      throw new NotFoundException('Demo checkout is currently disabled.');
    }
    const token = requiredText(rawToken, 'checkout link token', 43, /^[A-Za-z0-9_-]{43}$/);
    return this.txs.db.$transaction(async tx => {
      const pol = parsePolicyConfig((await tx.paymentPolicy.findUniqueOrThrow({ where: { id: 1 } })).configuration);
      if (!pol.gateway.simulationEnabled || !isSimulationEnvironmentPermitted()) throw new NotFoundException('Demo checkout is currently disabled.');
      const intent = await tx.paymentGatewayIntent.findUnique({
        where: { providerOrderRef: hash(token) },
        include: {
          client: { select: { displayName: true } },
          invoice: { select: { number: true, kind: true, financial: true } },
          attempts: { orderBy: { attemptNumber: 'asc' }, select: { attemptNumber: true, status: true, createdAt: true, isSimulated: true } },
        },
      });
      if (!intent || intent.mode !== GatewayMode.SIMULATED || intent.status === GatewayIntentStatus.EXPIRED || intent.expiresAt <= new Date()) {
        throw new NotFoundException('Checkout session not found, revoked, or expired.');
      }
      return {
        id: intent.id,
        isSimulated: true,
        mode: 'SIMULATED',
        banner: 'DEMO PAYMENT SIMULATION — NOT A REAL BANK TRANSACTION OR OFFICIAL GST RECEIPT',
        provider: intent.provider,
        status: intent.status,
        amount: intent.amount,
        currency: intent.currency,
        clientName: intent.client.displayName,
        documentNumber: intent.invoice.number,
        documentKind: intent.invoice.kind,
        expiresAt: intent.expiresAt,
        attempts: intent.attempts,
      };
    });
  }

  publicSimulateAttempt(rawToken: unknown, input: unknown) {
    if (!isSimulationEnvironmentPermitted()) {
      throw new ConflictException('Demo gateway simulation is strictly disabled outside explicit development and test environments.');
    }
    const token = requiredText(rawToken, 'checkout link token', 43, /^[A-Za-z0-9_-]{43}$/);
    const rawKeys = input && typeof input === 'object' ? Object.keys(input as Record<string, unknown>) : [];
    if (rawKeys.some(k => prohibitedFieldPattern.test(k))) {
      throw new BadRequestException('Real card, CVV, UPI PIN, or OTP credentials are prohibited in simulated checkout.');
    }
    const body = object(input, ['outcome', 'simulatedChannel', 'failureReason']);
    const outcome = choice(body.outcome, ['SUCCESS', 'FAILURE', 'CANCELLED', 'PENDING'] as const, 'simulated outcome');
    const channel = choice(body.simulatedChannel ?? 'SIMULATED_UPI', ['SIMULATED_UPI', 'SIMULATED_NETBANKING', 'SIMULATED_CARD_DEMO'] as const, 'demo channel');

    return this.txs.write(async tx => {
      await billingLock(tx);
      await paymentLock(tx);
      const pol = parsePolicyConfig((await tx.paymentPolicy.findUniqueOrThrow({ where: { id: 1 } })).configuration);
      if (!pol.gateway.simulationEnabled || !isSimulationEnvironmentPermitted()) throw new ConflictException('Demo gateway simulation is disabled.');

      const intent = await tx.paymentGatewayIntent.findUnique({
        where: { providerOrderRef: hash(token) },
        include: { attempts: true, invoice: { select: { id: true, kind: true, status: true, financial: true } } },
      });
      if (!intent || intent.mode !== GatewayMode.SIMULATED || intent.expiresAt <= new Date()) {
        throw new NotFoundException('Checkout session is unavailable or expired.');
      }
      if (intent.status === GatewayIntentStatus.SUCCEEDED_SIMULATED || intent.status === GatewayIntentStatus.EXPIRED) {
        throw new ConflictException('This demo checkout session has already been completed or revoked.');
      }
      if (outcome === 'SUCCESS') {
        const currentMax = await this.payableCeiling(tx, intent.invoice);
        if (D(intent.amount).gt(currentMax)) {
          throw new ConflictException(`Document payable balance changed to INR ${fixed(currentMax)}; checkout attempt blocked.`);
        }
      }

      const statusMap: Record<typeof outcome, GatewayIntentStatus> = {
        SUCCESS: GatewayIntentStatus.SUCCEEDED_SIMULATED,
        FAILURE: GatewayIntentStatus.FAILED_SIMULATED,
        CANCELLED: GatewayIntentStatus.CANCELLED_SIMULATED,
        PENDING: GatewayIntentStatus.PENDING,
      };
      const nextStatus = statusMap[outcome];
      const nextNum = intent.attempts.length + 1;
      const simRef = `SIM-${intent.id.slice(-6).toUpperCase()}-${nextNum}`;

      await tx.paymentGatewayAttempt.create({
        data: {
          intentId: intent.id,
          attemptNumber: nextNum,
          status: nextStatus,
          providerPaymentRef: simRef,
          failureReason: outcome === 'FAILURE' ? String(body.failureReason || 'Simulated bank decline').slice(0, 450) : null,
          isSimulated: true,
        },
      });
      await tx.paymentGatewayEvent.create({
        data: {
          intentId: intent.id,
          provider: intent.provider,
          eventType: `SIMULATED_${outcome}`,
          providerEventId: `sim_evt_${randomBytes(10).toString('hex')}`,
          payload: json({ outcome, simulatedChannel: channel, simRef, warning: 'SIMULATED_ONLY_NOT_REAL_LEDGER' }),
          processedAt: new Date(),
          isSimulated: true,
        },
      });
      const updated = await tx.paymentGatewayIntent.update({
        where: { id: intent.id },
        data: { status: nextStatus, settlementRef: outcome === 'SUCCESS' ? simRef : null },
      });
      return {
        isSimulated: true,
        banner: 'DEMO SIMULATION RECORDED — REAL CRM PAYMENTS AND GST LEDGERS REMAIN UNTOUCHED',
        status: updated.status,
        simulatedReference: simRef,
      };
    });
  }

  private async payableCeiling(tx: Tx, invoice: { id: string; kind: string; status: string; financial: unknown }) {
    if (invoice.status !== 'ISSUED') return D();
    if (invoice.kind === 'ADVANCE_REQUEST') {
      const linkedPaid = await tx.paymentRecord.findMany({
        where: { advanceRequestId: invoice.id, status: 'CONFIRMED', isSimulated: false },
        select: { amount: true, refundedAmount: true },
      });
      const collected = linkedPaid.reduce((s, p) => s.plus(D(p.amount).minus(p.refundedAmount)), D());
      const rem = D(string(record(invoice.financial).total) || '0').minus(collected);
      return rem.gt(0) ? rem : D();
    }
    const bal = (await this.allocations.balancesMap(tx, [invoice.id])).get(invoice.id);
    return D(bal?.outstanding ?? '0');
  }
}
