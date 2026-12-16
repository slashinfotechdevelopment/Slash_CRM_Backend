import { registerCases1 } from './attendance-phase6-2-4/cases-1';
import { registerWorkingSessionsAggregationEngine } from './attendance-phase6-2-4/working-sessions-aggregation-engine';
import { registerBreakAllocationCompleteContainmentEngine } from './attendance-phase6-2-4/break-allocation-complete-containment-engine';
import { registerGeometricOvertimeCalculationEngine } from './attendance-phase6-2-4/geometric-overtime-calculation-engine';
import { registerAttendanceStatusReconciliationSnapshots } from './attendance-phase6-2-4/attendance-status-reconciliation-snapshots';
import { registerRealMysqlConcurrencyLockSerialization } from './attendance-phase6-2-4/real-mysql-concurrency-lock-serialization';
import { Fixture } from './attendance-phase6-2-4/fixture';

describe('Phase 6.2.4: Deterministic Attendance Interval Calculation Engine (e2e)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerWorkingSessionsAggregationEngine(fixture);
  registerBreakAllocationCompleteContainmentEngine(fixture);
  registerGeometricOvertimeCalculationEngine(fixture);
  registerAttendanceStatusReconciliationSnapshots(fixture);
  registerRealMysqlConcurrencyLockSerialization(fixture);
});
