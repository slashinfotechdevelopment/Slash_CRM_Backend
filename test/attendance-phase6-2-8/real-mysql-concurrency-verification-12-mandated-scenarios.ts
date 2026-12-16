import type { Fixture } from './fixture';
import { registerRealMysqlConcurrencyVerification12MandatedScenariosCases1 } from './real-mysql-concurrency-verification-12-mandated-scenarios-cases-1';
import { registerRealMysqlConcurrencyVerification12MandatedScenariosCases2 } from './real-mysql-concurrency-verification-12-mandated-scenarios-cases-2';
import { registerRealMysqlConcurrencyVerification12MandatedScenariosCases3 } from './real-mysql-concurrency-verification-12-mandated-scenarios-cases-3';

export function registerRealMysqlConcurrencyVerification12MandatedScenarios(fixture: Fixture) {
  describe('Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios)', () => {
    registerRealMysqlConcurrencyVerification12MandatedScenariosCases1(fixture);
    registerRealMysqlConcurrencyVerification12MandatedScenariosCases2(fixture);
    registerRealMysqlConcurrencyVerification12MandatedScenariosCases3(fixture);
  });
}
