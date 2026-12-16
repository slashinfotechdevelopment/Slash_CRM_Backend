import type { Fixture } from './fixture';
import { registerEmployeeCorrectionRequestWorkflowCases1 } from './employee-correction-request-workflow-cases-1';
import { registerEmployeeCorrectionRequestWorkflowCases2 } from './employee-correction-request-workflow-cases-2';
import { registerEmployeeCorrectionRequestWorkflowCases3 } from './employee-correction-request-workflow-cases-3';
import { EmployeeCorrectionRequestWorkflowState } from './employee-correction-request-workflow-state';

export function registerEmployeeCorrectionRequestWorkflow(fixture: Fixture) {
  describe('1. Employee Correction Request Workflow', () => {
    const scenario = new EmployeeCorrectionRequestWorkflowState();
    registerEmployeeCorrectionRequestWorkflowCases1(fixture, scenario);
    registerEmployeeCorrectionRequestWorkflowCases2(fixture);
    registerEmployeeCorrectionRequestWorkflowCases3(fixture);
  });
}
