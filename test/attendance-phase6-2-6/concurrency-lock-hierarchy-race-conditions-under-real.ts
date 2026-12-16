import type { Fixture } from './fixture';
import { registerConcurrencyLockHierarchyRaceConditionsUnderRealCases1 } from './concurrency-lock-hierarchy-race-conditions-under-real-cases-1';
import { registerConcurrencyLockHierarchyRaceConditionsUnderRealCases2 } from './concurrency-lock-hierarchy-race-conditions-under-real-cases-2';

export function registerConcurrencyLockHierarchyRaceConditionsUnderReal(fixture: Fixture) {
  describe('3. Concurrency, Lock Hierarchy & Race Conditions Under Real MySQL', () => {
    registerConcurrencyLockHierarchyRaceConditionsUnderRealCases1(fixture);
    registerConcurrencyLockHierarchyRaceConditionsUnderRealCases2(fixture);
  });
}
