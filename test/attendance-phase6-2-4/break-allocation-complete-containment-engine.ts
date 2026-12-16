import type { Fixture } from './fixture';
import { registerBreakAllocationCompleteContainmentEngineCases1 } from './break-allocation-complete-containment-engine-cases-1';
import { registerBreakAllocationCompleteContainmentEngineCases2 } from './break-allocation-complete-containment-engine-cases-2';

export function registerBreakAllocationCompleteContainmentEngine(fixture: Fixture) {
  describe('2. Break Allocation & Complete Containment Engine', () => {
    registerBreakAllocationCompleteContainmentEngineCases1(fixture);
    registerBreakAllocationCompleteContainmentEngineCases2(fixture);
  });
}
