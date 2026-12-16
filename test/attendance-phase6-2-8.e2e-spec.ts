import { registerCases1 } from './attendance-phase6-2-8/cases-1';
import { registerCleanup } from './attendance-phase6-2-8/cleanup';
import { registerRealMysqlConcurrencyVerification12MandatedScenarios } from './attendance-phase6-2-8/real-mysql-concurrency-verification-12-mandated-scenarios';
import { registerSubsystemWideApiIntegrationSecurityVerification } from './attendance-phase6-2-8/subsystem-wide-api-integration-security-verification';
import { Fixture } from './attendance-phase6-2-8/fixture';

describe('Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerCleanup(fixture);
  registerRealMysqlConcurrencyVerification12MandatedScenarios(fixture);
  registerSubsystemWideApiIntegrationSecurityVerification(fixture);
});
