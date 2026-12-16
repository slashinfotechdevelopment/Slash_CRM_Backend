import { registerCases1 } from './attendance-phase6-2-5/cases-1';
import { registerOvertimeRequestLifecycle } from './attendance-phase6-2-5/overtime-request-lifecycle';
import { registerWfhRequestLifecycle } from './attendance-phase6-2-5/wfh-request-lifecycle';
import { registerRealMysqlConcurrencySerialization } from './attendance-phase6-2-5/real-mysql-concurrency-serialization';
import { Fixture } from './attendance-phase6-2-5/fixture';

describe('Phase 6.2.5: Overtime & WFH Request Lifecycle (e2e)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerOvertimeRequestLifecycle(fixture);
  registerWfhRequestLifecycle(fixture);
  registerRealMysqlConcurrencySerialization(fixture);
});
