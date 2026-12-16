import { ConflictException } from '@nestjs/common';
import { BankDirection, ReconciliationTarget } from '../../../generated/prisma/enums';
import { D, fixed, money } from './payment-values.util';

export function resolveExpectedGross(
  direction: BankDirection,
  targetKind: ReconciliationTarget,
  matchedAmount: ReturnType<typeof D>,
  feeAmount: ReturnType<typeof D>,
  rawGross?: unknown,
): string {
  let expectedGross: ReturnType<typeof D>;
  if (targetKind === ReconciliationTarget.CUSTOMER_PAYMENT) {
    if (direction !== BankDirection.CREDIT) {
      throw new ConflictException('Customer payments only reconcile against CREDIT statement lines.');
    }
    expectedGross = matchedAmount.plus(feeAmount);
  } else if (targetKind === ReconciliationTarget.PAYMENT_REFUND || targetKind === ReconciliationTarget.STIPEND_DISBURSEMENT) {
    if (direction !== BankDirection.DEBIT) {
      const label = targetKind === ReconciliationTarget.PAYMENT_REFUND ? 'Customer refunds' : 'Stipend disbursements';
      throw new ConflictException(label + ' only reconcile against DEBIT statement lines.');
    }
    expectedGross = matchedAmount.minus(feeAmount);
    if (expectedGross.lte(0)) {
      throw new ConflictException('For DEBIT payout reconciliation, matched bank outflow minus fees must be positive.');
    }
  } else {
    throw new ConflictException('Reconciliation target kind ' + String(targetKind) + ' is not supported without a linked transaction entity.');
  }

  if (rawGross !== undefined && rawGross !== null && String(rawGross).trim() !== '') {
    const provided = money(rawGross, 'gross amount');
    if (!provided.eq(expectedGross)) {
      const formula = direction === BankDirection.CREDIT ? 'matchedAmount + feeAmount' : 'matchedAmount - feeAmount';
      throw new ConflictException('Inconsistent gross/net amounts: gross INR ' + fixed(provided) + ' must equal ' + formula + ' (INR ' + fixed(expectedGross) + ').');
    }
  }
  return fixed(expectedGross);
}
