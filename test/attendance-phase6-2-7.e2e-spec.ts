import { registerCases1 } from './attendance-phase6-2-7/cases-1';
import { registerCleanup } from './attendance-phase6-2-7/cleanup';
import { registerEodReconciliationCoreCutoffEnforcement } from './attendance-phase6-2-7/eod-reconciliation-core-cutoff-enforcement';
import { registerAnomalyIdentificationQuarantine } from './attendance-phase6-2-7/anomaly-identification-quarantine';
import { registerIdempotencyConcurrencySafeguards } from './attendance-phase6-2-7/idempotency-concurrency-safeguards';
import { registerQueryingPermissionsDataScopes } from './attendance-phase6-2-7/querying-permissions-data-scopes';
import { registerAnomalyResolutionDisputeWorkflow } from './attendance-phase6-2-7/anomaly-resolution-dispute-workflow';
import { registerTargetedAuditPersistenceSystemClosureForceAuth } from './attendance-phase6-2-7/targeted-audit-persistence-system-closure-force-auth';
import { Fixture } from './attendance-phase6-2-7/fixture';

describe('Phase 6.2.7: EOD Reconciliation & Anomaly Quarantine (e2e)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerCleanup(fixture);
  registerEodReconciliationCoreCutoffEnforcement(fixture);
  registerAnomalyIdentificationQuarantine(fixture);
  registerIdempotencyConcurrencySafeguards(fixture);
  registerQueryingPermissionsDataScopes(fixture);
  registerAnomalyResolutionDisputeWorkflow(fixture);
  registerTargetedAuditPersistenceSystemClosureForceAuth(fixture);
});
