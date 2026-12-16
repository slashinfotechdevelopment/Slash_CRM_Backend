import { registerCases1 } from './tasks-phase6-3-5/cases-1';
import { registerEmployeePersonalDashboardGetApiTasksDashboard } from './tasks-phase6-3-5/employee-personal-dashboard-get-api-tasks-dashboard';
import { registerManagerTeamDashboardGetApiTasksDashboard } from './tasks-phase6-3-5/manager-team-dashboard-get-api-tasks-dashboard';
import { registerAdminOrganizationDashboardGetApiTasksDashboard } from './tasks-phase6-3-5/admin-organization-dashboard-get-api-tasks-dashboard';
import { registerClientAccountIsolation } from './tasks-phase6-3-5/client-account-isolation';
import { registerTaskSummaryReportGetApiTasksReports } from './tasks-phase6-3-5/task-summary-report-get-api-tasks-reports';
import { registerWorkingHoursReportGetApiTasksReports } from './tasks-phase6-3-5/working-hours-report-get-api-tasks-reports';
import { registerEmployeeTaskPerformanceReportGetApiTasks } from './tasks-phase6-3-5/employee-task-performance-report-get-api-tasks';
import { registerOverdueTasksReportGetApiTasksReports } from './tasks-phase6-3-5/overdue-tasks-report-get-api-tasks-reports';
import { registerReviewSummaryReportGetApiTasksReports } from './tasks-phase6-3-5/review-summary-report-get-api-tasks-reports';
import { registerEmptyDatasetHandling } from './tasks-phase6-3-5/empty-dataset-handling';
import { registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerification } from './tasks-phase6-3-5/advanced-interval-calculation-historical-completion-denominator-verification';
import { Fixture } from './tasks-phase6-3-5/fixture';

describe('Phase 6.3.5: Employee Task Dashboard & Reports (e2e & MySQL Integration)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerEmployeePersonalDashboardGetApiTasksDashboard(fixture);
  registerManagerTeamDashboardGetApiTasksDashboard(fixture);
  registerAdminOrganizationDashboardGetApiTasksDashboard(fixture);
  registerClientAccountIsolation(fixture);
  registerTaskSummaryReportGetApiTasksReports(fixture);
  registerWorkingHoursReportGetApiTasksReports(fixture);
  registerEmployeeTaskPerformanceReportGetApiTasks(fixture);
  registerOverdueTasksReportGetApiTasksReports(fixture);
  registerReviewSummaryReportGetApiTasksReports(fixture);
  registerEmptyDatasetHandling(fixture);
  registerAdvancedIntervalCalculationHistoricalCompletionDenominatorVerification(fixture);
});
