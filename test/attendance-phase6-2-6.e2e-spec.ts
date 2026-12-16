import { registerCases1 } from './attendance-phase6-2-6/cases-1';
import { registerCleanup } from './attendance-phase6-2-6/cleanup';
import { registerEmployeeCorrectionRequestWorkflow } from './attendance-phase6-2-6/employee-correction-request-workflow';
import { registerManagerHrReviewScopeEnforcement } from './attendance-phase6-2-6/manager-hr-review-scope-enforcement';
import { registerConcurrencyLockHierarchyRaceConditionsUnderReal } from './attendance-phase6-2-6/concurrency-lock-hierarchy-race-conditions-under-real';
import { Fixture } from './attendance-phase6-2-6/fixture';

describe('Phase 6.2.6: Correction Request & Dispute Resolution Workflow (e2e)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerCleanup(fixture);
  registerEmployeeCorrectionRequestWorkflow(fixture);
  registerManagerHrReviewScopeEnforcement(fixture);
  registerConcurrencyLockHierarchyRaceConditionsUnderReal(fixture);
});
