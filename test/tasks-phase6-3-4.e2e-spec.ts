import { registerCases1 } from './tasks-phase6-3-4/cases-1';
import { registerTaskStatusTransitionMachine } from './tasks-phase6-3-4/task-status-transition-machine';
import { registerTaskSubmissionForReview } from './tasks-phase6-3-4/task-submission-for-review';
import { registerReviewerAuthorizationAntiSelfApproval } from './tasks-phase6-3-4/reviewer-authorization-anti-self-approval';
import { registerMultiRoundReviewWorkflowCycle } from './tasks-phase6-3-4/multi-round-review-workflow-cycle';
import { registerReviewRejectionExplicitReopening } from './tasks-phase6-3-4/review-rejection-explicit-reopening';
import { registerTaskCommentsCollaboration } from './tasks-phase6-3-4/task-comments-collaboration';
import { registerTaskAttachments } from './tasks-phase6-3-4/task-attachments';
import { registerSecurityScopesCrossDepartmentIsolation } from './tasks-phase6-3-4/security-scopes-cross-department-isolation';
import { registerTimerAuditTrailPreservation } from './tasks-phase6-3-4/timer-audit-trail-preservation';
import { Fixture } from './tasks-phase6-3-4/fixture';

describe('Phase 6.3.4: Task Workflow & Collaboration (e2e & MySQL Integration)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerTaskStatusTransitionMachine(fixture);
  registerTaskSubmissionForReview(fixture);
  registerReviewerAuthorizationAntiSelfApproval(fixture);
  registerMultiRoundReviewWorkflowCycle(fixture);
  registerReviewRejectionExplicitReopening(fixture);
  registerTaskCommentsCollaboration(fixture);
  registerTaskAttachments(fixture);
  registerSecurityScopesCrossDepartmentIsolation(fixture);
  registerTimerAuditTrailPreservation(fixture);
});
