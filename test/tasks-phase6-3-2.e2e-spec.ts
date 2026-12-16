import { registerCases1 } from './tasks-phase6-3-2/cases-1';
import { registerTaskCreationAtomicTaskCodeGeneration } from './tasks-phase6-3-2/task-creation-atomic-task-code-generation';
import { registerTaskListingSearchFiltersAndPagination } from './tasks-phase6-3-2/task-listing-search-filters-and-pagination';
import { registerTaskDetailsScopeSecurityBoundaries } from './tasks-phase6-3-2/task-details-scope-security-boundaries';
import { registerTaskFieldUpdatesStatusHistory } from './tasks-phase6-3-2/task-field-updates-status-history';
import { registerTaskReassignmentHistoryTracking } from './tasks-phase6-3-2/task-reassignment-history-tracking';
import { registerSoftDeleteAuditHistoryEndpoint } from './tasks-phase6-3-2/soft-delete-audit-history-endpoint';
import { registerRealMysqlConcurrencyScenarios } from './tasks-phase6-3-2/real-mysql-concurrency-scenarios';
import { registerTagTaxonomyManagementTasksManageTags } from './tasks-phase6-3-2/tag-taxonomy-management-tasks-manage-tags';
import { registerTasksViewOwnPermissionAccessConsistency } from './tasks-phase6-3-2/tasks-view-own-permission-access-consistency';
import { Fixture } from './tasks-phase6-3-2/fixture';

describe('Phase 6.3.2: Task Management & Assignment (e2e & MySQL Concurrency)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerTaskCreationAtomicTaskCodeGeneration(fixture);
  registerTaskListingSearchFiltersAndPagination(fixture);
  registerTaskDetailsScopeSecurityBoundaries(fixture);
  registerTaskFieldUpdatesStatusHistory(fixture);
  registerTaskReassignmentHistoryTracking(fixture);
  registerSoftDeleteAuditHistoryEndpoint(fixture);
  registerRealMysqlConcurrencyScenarios(fixture);
  registerTagTaxonomyManagementTasksManageTags(fixture);
  registerTasksViewOwnPermissionAccessConsistency(fixture);
});
