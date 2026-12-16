import { registerSetup } from './attendance-phase6-2-3/setup';
import { registerCleanup } from './attendance-phase6-2-3/cleanup';
import { registerCheckInCheckOutSingleSessionLifecycle } from './attendance-phase6-2-3/check-in-check-out-single-session-lifecycle';
import { registerMultiSessionShiftSupport } from './attendance-phase6-2-3/multi-session-shift-support';
import { registerBreakLifecycleChronologicalAllocation } from './attendance-phase6-2-3/break-lifecycle-chronological-allocation';
import { registerTodayStatusHistoryApiWithDataScopes } from './attendance-phase6-2-3/today-status-history-api-with-data-scopes';
import { Fixture } from './attendance-phase6-2-3/fixture';

describe('Phase 6.2.3: Attendance Check-in, Check-out & Break Lifecycle (e2e)', () => {
  const fixture = new Fixture();
  registerSetup(fixture);
  registerCleanup(fixture);
  registerCheckInCheckOutSingleSessionLifecycle(fixture);
  registerMultiSessionShiftSupport(fixture);
  registerBreakLifecycleChronologicalAllocation(fixture);
  registerTodayStatusHistoryApiWithDataScopes(fixture);
});
