import type { Fixture } from './fixture';
import { registerOvertimeRequestLifecycleCases1 } from './overtime-request-lifecycle-cases-1';
import { registerOvertimeRequestLifecycleCases2 } from './overtime-request-lifecycle-cases-2';
import { OvertimeRequestLifecycleState } from './overtime-request-lifecycle-state';

export function registerOvertimeRequestLifecycle(fixture: Fixture) {
  describe('1. Overtime Request Lifecycle', () => {
    const scenario = new OvertimeRequestLifecycleState();
    registerOvertimeRequestLifecycleCases1(fixture, scenario);
    registerOvertimeRequestLifecycleCases2(fixture, scenario);
  });
}
