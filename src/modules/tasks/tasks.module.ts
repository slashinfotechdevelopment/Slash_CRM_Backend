import { Module } from '@nestjs/common';
import { ProjectAccessModule } from '../projects/project-access.module';
import { DatabaseModule } from '../../database/database.module';
import { UsersModule } from '../users/users.module';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../../common/audit/audit.module';
import { TaskTimerController } from './controllers/task-timer.controller';
import { TaskReportsController } from './controllers/task-reports.controller';
import { TaskRecordsController } from './controllers/task-records.controller';
import { TaskReviewController } from './controllers/task-review.controller';
import { TaskCollaborationController } from './controllers/task-collaboration.controller';
import { TaskAttachmentController } from './controllers/task-attachment.controller';
import { TaskRecordAccessService } from './services/task-record-access.service';
import { TaskCreateService } from './services/task-create.service';
import { TaskReadService } from './services/task-read.service';
import { TaskRecordWriteService } from './services/task-record-write.service';
import { TaskAssignmentService } from './services/task-assignment.service';
import { TaskTagService } from './services/task-tag.service';
import { TaskCodeService } from './services/task-code.service';
import { TaskTimerStartService } from './services/task-timer-start.service';
import { TaskTimerStopService } from './services/task-timer-stop.service';
import { TaskTimerStatusService } from './services/task-timer-status.service';
import { TaskTimeQueryService } from './services/task-time-query.service';
import { TaskTimerAccessService } from './services/task-timer-access.service';
import { TaskWorkflowAccessService } from './services/task-workflow-access.service';
import { TaskReviewService } from './services/task-review.service';
import { TaskReviewDecisionService } from './services/task-review-decision.service';
import { TaskCommentService } from './services/task-comment.service';
import { TaskAttachmentService } from './services/task-attachment.service';
import { TaskLifecycleService } from './services/task-lifecycle.service';
import { TaskPersonalDashboardService } from './services/task-personal-dashboard.service';
import { TaskTeamDashboardService } from './services/task-team-dashboard.service';
import { TaskOrganizationDashboardService } from './services/task-organization-dashboard.service';
import { TaskOutcomeReportService } from './services/task-outcome-report.service';
import { TaskWorkingHoursService } from './services/task-working-hours.service';
import { TaskPerformanceReportService } from './services/task-performance-report.service';
import { TaskCompletionMetricsService } from './services/task-completion-metrics.service';
import { TaskTimerAutoPauseModule } from './task-timer-auto-pause.module';
import { LocalStorageProvider } from './storage/local-storage.provider';
import { ClamAvScannerService } from './storage/services/clamav-scanner.service';
import { MediaUploadService } from './storage/services/media-upload.service';
import { MediaDownloadService } from './storage/services/media-download.service';
import { MediaLifecycleService } from './storage/services/media-lifecycle.service';
import { TasksStorageReconciliationService } from './storage/services/tasks-storage-reconciliation.service';

@Module({
  imports: [
    DatabaseModule,
    UsersModule,
    AuthModule,
    AuditModule,
    TaskTimerAutoPauseModule,
    ProjectAccessModule,
  ],
  controllers: [TaskTimerController, TaskReportsController, TaskRecordsController, TaskReviewController, TaskCollaborationController, TaskAttachmentController],
  providers: [
    TaskRecordAccessService,
    TaskCreateService,
    TaskReadService,
    TaskRecordWriteService,
    TaskAssignmentService,
    TaskTagService,
    TaskCodeService,
    TaskTimerStartService,
    TaskTimerStopService,
    TaskTimerStatusService,
    TaskTimeQueryService,
    TaskTimerAccessService,
    TaskWorkflowAccessService,
    TaskReviewService,
    TaskReviewDecisionService,
    TaskCommentService,
    TaskAttachmentService,
    TaskLifecycleService,
    TaskPersonalDashboardService,
    TaskTeamDashboardService,
    TaskOrganizationDashboardService,
    TaskOutcomeReportService,
    TaskWorkingHoursService,
    TaskPerformanceReportService,
    TaskCompletionMetricsService,
    LocalStorageProvider,
    ClamAvScannerService,
    MediaUploadService,
    MediaDownloadService,
    MediaLifecycleService,
    TasksStorageReconciliationService,
  ],
  exports: [
    TaskRecordAccessService,
    TaskCreateService,
    TaskCodeService,
    TaskTimerStatusService,
    TaskWorkflowAccessService,
    TaskPersonalDashboardService,
    TaskTeamDashboardService,
    TaskOrganizationDashboardService,
    TaskOutcomeReportService,
    TaskWorkingHoursService,
    TaskPerformanceReportService,
    LocalStorageProvider,
    ClamAvScannerService,
    MediaUploadService,
    TasksStorageReconciliationService,
  ],
})
export class TasksModule {}
