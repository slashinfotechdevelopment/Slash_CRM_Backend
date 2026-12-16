import type { Fixture } from './fixture';
import { registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerificationCases1 } from './advanced-interval-calculation-historical-completion-denominator-verification-cases-1';
import { registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerificationCases2 } from './advanced-interval-calculation-historical-completion-denominator-verification-cases-2';
import { registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerificationCases3 } from './advanced-interval-calculation-historical-completion-denominator-verification-cases-3';

export function registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerification(fixture: Fixture) {
  describe('11. Advanced Interval Calculation & Historical Completion Denominator Verification', () => {
    registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerificationCases1(fixture);
    registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerificationCases2(fixture);
    registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerificationCases3(fixture);
  });
}
