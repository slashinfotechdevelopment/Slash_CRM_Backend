import { registerCases1 } from './attendance-phase6-2-2/cases-1';
import { registerShiftDefinitionCrudNestedBreakPolicyValidation } from './attendance-phase6-2-2/shift-definition-crud-nested-break-policy-validation';
import { registerShiftAssignmentMathematicalNonOverlapValidation } from './attendance-phase6-2-2/shift-assignment-mathematical-non-overlap-validation';
import { registerEmployeeDataScopeSelfViewPermissions } from './attendance-phase6-2-2/employee-data-scope-self-view-permissions';
import { registerShiftAssignmentUpdatesSafeDeletionLifecycle } from './attendance-phase6-2-2/shift-assignment-updates-safe-deletion-lifecycle';
import { Fixture } from './attendance-phase6-2-2/fixture';

describe('Phase 6.2.2: Attendance Shift Management & Policy Engine (e2e)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerShiftDefinitionCrudNestedBreakPolicyValidation(fixture);
  registerShiftAssignmentMathematicalNonOverlapValidation(fixture);
  registerEmployeeDataScopeSelfViewPermissions(fixture);
  registerShiftAssignmentUpdatesSafeDeletionLifecycle(fixture);
});
