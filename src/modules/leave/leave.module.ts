import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { RolesModule } from '../roles/roles.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { LeavePolicyController } from './controllers/leave-policy.controller';
import { LeaveHolidayController } from './controllers/leave-holiday.controller';
import { LeaveRequestController } from './controllers/leave-request.controller';
import { LeaveBalanceController } from './controllers/leave-balance.controller';
import { LeavePolicyService } from './services/leave-policy.service';
import { LeaveHolidayService } from './services/leave-holiday.service';
import { LeaveHolidayFeedService } from './services/leave-holiday-feed.service';
import { LeaveWorkdayService } from './services/leave-workday.service';
import { LeaveApplicationService } from './services/leave-application.service';
import { LeaveCancellationService } from './services/leave-cancellation.service';
import { LeaveReviewService } from './services/leave-review.service';
import { LeaveBalanceService } from './services/leave-balance.service';
import { LeaveQueryService } from './services/leave-query.service';

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    AuthModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
  ],
  controllers: [LeavePolicyController, LeaveHolidayController, LeaveRequestController, LeaveBalanceController],
  providers: [
    LeavePolicyService,
    LeaveHolidayService,
    LeaveHolidayFeedService,
    LeaveWorkdayService,
    LeaveApplicationService,
    LeaveCancellationService,
    LeaveReviewService,
    LeaveBalanceService,
    LeaveQueryService,
  ],
  exports: [
    LeavePolicyService,
    LeaveHolidayService,
    LeaveHolidayFeedService,
    LeaveWorkdayService,
    LeaveApplicationService,
    LeaveCancellationService,
    LeaveReviewService,
    LeaveBalanceService,
    LeaveQueryService,
  ],
})
export class LeaveModule {}
