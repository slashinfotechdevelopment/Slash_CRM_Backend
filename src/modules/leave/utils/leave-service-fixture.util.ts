import { Test, TestingModule } from '@nestjs/testing';
import { LeavePolicyService } from '../services/leave-policy.service';
import { LeaveHolidayService } from '../services/leave-holiday.service';
import { LeaveHolidayFeedService } from '../services/leave-holiday-feed.service';
import { LeaveWorkdayService } from '../services/leave-workday.service';
import { LeaveApplicationService } from '../services/leave-application.service';
import { LeaveCancellationService } from '../services/leave-cancellation.service';
import { LeaveReviewService } from '../services/leave-review.service';
import { LeaveBalanceService } from '../services/leave-balance.service';
import { LeaveQueryService } from '../services/leave-query.service';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';

export async function createLeaveServiceFixture() {
  let prisma: any;
  let auditService: any;

  prisma = {
    $transaction: jest.fn(async (cb) => cb(prisma)),
    $queryRaw: jest.fn(),
    leaveType: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    leavePolicyVersion: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    leaveBalance: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    leaveRequest: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    leaveApproval: {
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    leaveCancellationRequest: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    leaveTransaction: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    holiday: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    weeklyOffPolicy: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    employeeProfile: {
      findUnique: jest.fn(),
    },
    attendanceRecord: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    employeeShiftAssignment: {
      findFirst: jest.fn(),
    },
    shiftDefinition: {
      findFirst: jest.fn(),
    },
  };

  auditService = {
    logAudit: jest.fn().mockResolvedValue(undefined),
    logActivity: jest.fn().mockResolvedValue(undefined),
  };

  const module: TestingModule = await Test.createTestingModule({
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
      { provide: PrismaService, useValue: prisma },
      { provide: AuditService, useValue: auditService },
    ],
  }).compile();

  const services = {
    policyService: module.get(LeavePolicyService),
    holidayService: module.get(LeaveHolidayService),
    holidayFeedService: module.get(LeaveHolidayFeedService),
    workdayService: module.get(LeaveWorkdayService),
    applicationService: module.get(LeaveApplicationService),
    cancellationService: module.get(LeaveCancellationService),
    reviewService: module.get(LeaveReviewService),
    balanceService: module.get(LeaveBalanceService),
    queryService: module.get(LeaveQueryService),
  };

  return { services, prisma, auditService };
}
