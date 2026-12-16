import { registerCases1 } from './user-lifecycle/cases-1';
import { registerUnauthenticatedAndIdorProtection } from './user-lifecycle/unauthenticated-and-idor-protection';
import { registerAuthenticationProfileEndpoint } from './user-lifecycle/authentication-profile-endpoint';
import { registerUserCreationLifecycle } from './user-lifecycle/user-creation-lifecycle';
import { registerUserListingAndDetails } from './user-lifecycle/user-listing-and-details';
import { registerUserUpdatingAndManagement } from './user-lifecycle/user-updating-and-management';
import { registerStatusChangeSoftDeleteAndRestoreLifecycle } from './user-lifecycle/status-change-soft-delete-and-restore-lifecycle';
import { Fixture } from './user-lifecycle/fixture';

describe('User Management & Auth Full E2E Lifecycle (e2e)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerUnauthenticatedAndIdorProtection(fixture);
  registerAuthenticationProfileEndpoint(fixture);
  registerUserCreationLifecycle(fixture);
  registerUserListingAndDetails(fixture);
  registerUserUpdatingAndManagement(fixture);
  registerStatusChangeSoftDeleteAndRestoreLifecycle(fixture);
});
