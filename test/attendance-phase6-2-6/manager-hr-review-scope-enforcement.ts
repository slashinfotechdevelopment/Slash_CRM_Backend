import type { Fixture } from './fixture';
import { registerManagerHrReviewScopeEnforcementCases1 } from './manager-hr-review-scope-enforcement-cases-1';
import { registerManagerHrReviewScopeEnforcementCases2 } from './manager-hr-review-scope-enforcement-cases-2';
import { ManagerHrReviewScopeEnforcementState } from './manager-hr-review-scope-enforcement-state';

export function registerManagerHrReviewScopeEnforcement(fixture: Fixture) {
  describe('2. Manager / HR Review & Scope Enforcement', () => {
    const scenario = new ManagerHrReviewScopeEnforcementState();
    registerManagerHrReviewScopeEnforcementCases1(fixture, scenario);
    registerManagerHrReviewScopeEnforcementCases2(fixture, scenario);
  });
}
