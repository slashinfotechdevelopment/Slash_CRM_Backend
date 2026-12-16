import { AttendanceReconciliationOutcomeService } from './services/attendance-reconciliation-outcome.service';
import { AttendanceRecordReconciliationService } from './services/attendance-record-reconciliation.service';
import { AttendanceCorrectionSessionRepository } from './repositories/attendance-correction-session.repository';
import { AttendanceCorrectionRecordService } from './services/attendance-correction-record.service';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { RolesModule } from '../roles/roles.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { AttendanceShiftsController } from './controllers/attendance-shifts.controller';
import { AttendanceShiftDefinitionService } from './services/attendance-shift-definition.service';
import { AttendanceShiftAssignmentService } from './services/attendance-shift-assignment.service';
import { AttendanceShiftQueryService } from './services/attendance-shift-query.service';
import { AttendanceAccessService } from './services/attendance-access.service';
import { AttendanceController } from './controllers/attendance.controller';
import { AttendanceCheckInService } from './services/attendance-check-in.service';
import { AttendanceCheckOutService } from './services/attendance-check-out.service';
import { AttendanceBreakService } from './services/attendance-break.service';
import { AttendanceTodayService } from './services/attendance-today.service';
import { AttendanceHistoryService } from './services/attendance-history.service';
import { AttendanceRecordRecalculationService } from './services/attendance-record-recalculation.service';
import { AttendanceCalculationService } from './services/attendance-calculation.service';
import { AttendanceOvertimeController } from './controllers/attendance-overtime.controller';
import { AttendanceOvertimeRequestService } from './services/attendance-overtime-request.service';
import { AttendanceOvertimeReviewService } from './services/attendance-overtime-review.service';
import { AttendanceOvertimeQueryService } from './services/attendance-overtime-query.service';
import { AttendanceWfhController } from './controllers/attendance-wfh.controller';
import { AttendanceWfhRequestService } from './services/attendance-wfh-request.service';
import { AttendanceWfhReviewService } from './services/attendance-wfh-review.service';
import { AttendanceWfhQueryService } from './services/attendance-wfh-query.service';
import { AttendanceCorrectionController } from './controllers/attendance-correction.controller';
import { AttendanceCorrectionRequestService } from './services/attendance-correction-request.service';
import { AttendanceCorrectionQueryService } from './services/attendance-correction-query.service';
import { AttendanceCorrectionReviewService } from './services/attendance-correction-review.service';
import { AttendanceReconciliationController } from './controllers/attendance-reconciliation.controller';
import { AttendanceReconciliationRunService } from './services/attendance-reconciliation-run.service';
import { AttendanceReconciliationQueryService } from './services/attendance-reconciliation-query.service';
import { AttendanceAnomalyQueryService } from './services/attendance-anomaly-query.service';
import { AttendanceAnomalyResolutionService } from './services/attendance-anomaly-resolution.service';

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    AuthModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
  ],
  controllers: [
    AttendanceShiftsController,
    AttendanceController,
    AttendanceOvertimeController,
    AttendanceWfhController,
    AttendanceCorrectionController,
    AttendanceReconciliationController,
  ],
  providers: [
    AttendanceReconciliationOutcomeService,
    AttendanceRecordReconciliationService,
    AttendanceCorrectionSessionRepository,
    AttendanceCorrectionRecordService,
    AttendanceShiftDefinitionService,
    AttendanceShiftAssignmentService,
    AttendanceShiftQueryService,
    AttendanceAccessService,
    AttendanceCheckInService,
    AttendanceCheckOutService,
    AttendanceBreakService,
    AttendanceTodayService,
    AttendanceHistoryService,
    AttendanceRecordRecalculationService,
    AttendanceCalculationService,
    AttendanceOvertimeRequestService,
    AttendanceOvertimeReviewService,
    AttendanceOvertimeQueryService,
    AttendanceWfhRequestService,
    AttendanceWfhReviewService,
    AttendanceWfhQueryService,
    AttendanceCorrectionRequestService,
    AttendanceCorrectionQueryService,
    AttendanceCorrectionReviewService,
    AttendanceReconciliationRunService,
    AttendanceReconciliationQueryService,
    AttendanceAnomalyQueryService,
    AttendanceAnomalyResolutionService,
  ],
  exports: [
    AttendanceShiftDefinitionService,
    AttendanceShiftAssignmentService,
    AttendanceShiftQueryService,
    AttendanceAccessService,
    AttendanceCheckInService,
    AttendanceCheckOutService,
    AttendanceBreakService,
    AttendanceTodayService,
    AttendanceHistoryService,
    AttendanceRecordRecalculationService,
    AttendanceCalculationService,
    AttendanceOvertimeRequestService,
    AttendanceOvertimeReviewService,
    AttendanceOvertimeQueryService,
    AttendanceWfhRequestService,
    AttendanceWfhReviewService,
    AttendanceWfhQueryService,
    AttendanceCorrectionRequestService,
    AttendanceCorrectionQueryService,
    AttendanceCorrectionReviewService,
    AttendanceReconciliationRunService,
    AttendanceReconciliationQueryService,
    AttendanceAnomalyQueryService,
    AttendanceAnomalyResolutionService,
  ],
})
export class AttendanceModule {}
