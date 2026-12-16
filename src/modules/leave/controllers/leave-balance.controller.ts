import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/types/auth-session.types';
import { LeaveBalanceService } from '../services/leave-balance.service';
import { LeaveQueryService } from '../services/leave-query.service';
import { AdjustLeaveBalanceDto } from '../dto/adjust-leave-balance.dto';
import { QueryLeaveBalancesDto, QueryLeaveCalendarDto, QueryLeaveReportDto, QueryLeaveTransactionsDto } from '../dto/query-leave.dto';
import { leaveRoutePaths, leaveRoutePermissions } from '../routes/leave.routes';

@ApiTags('Leave Management')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(leaveRoutePaths.base)
export class LeaveBalanceController {
  constructor(
    private readonly balanceService: LeaveBalanceService,
    private readonly queryService: LeaveQueryService,
  ) {}

  // =========================================================================
  // LEAVE BALANCES & AUDIT LEDGER
  // =========================================================================
  @Get(leaveRoutePaths.getMyBalances)
  @ApiOperation({ summary: 'Get current user leave balances for fiscal year' })
  @ApiResponse({ status: 200, description: 'Leave balances retrieved successfully.' })
  async getMyBalances(
    @Query('year') yearStr: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const year = yearStr ? parseInt(yearStr, 10) : new Date().getFullYear();
    const data = await this.balanceService.getEmployeeBalances(user.sub, year);
    return {
      success: true,
      message: 'My leave balances retrieved successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getEmployeeBalances)
  @RequirePermissions(leaveRoutePermissions.viewBalances)
  @ApiOperation({ summary: 'Get leave balances for any employee (HR / Manager)' })
  @ApiResponse({ status: 200, description: 'Employee balances retrieved successfully.' })
  async getEmployeeBalances(@Query() query: QueryLeaveBalancesDto) {
    if (!query.userId) {
      const summary = await this.queryService.getLeaveReportSummary({ year: query.year });
      return {
        success: true,
        message: 'Leave balances retrieved successfully.',
        data: summary,
      };
    }
    const data = await this.balanceService.getEmployeeBalances(query.userId, query.year);
    return {
      success: true,
      message: 'Employee leave balances retrieved successfully.',
      data,
    };
  }

  @Post(leaveRoutePaths.adjustLeaveBalance)
  @RequirePermissions(leaveRoutePermissions.adjustBalances)
  @ApiOperation({ summary: 'Manual leave balance adjustment with full 6-bucket audit ledger' })
  @ApiResponse({ status: 200, description: 'Leave balance adjusted successfully.' })
  async adjustLeaveBalance(
    @Body() dto: AdjustLeaveBalanceDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.balanceService.adjustLeaveBalance(dto, user.sub);
    return {
      success: true,
      message: 'Leave balance adjusted successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getTransactions)
  @RequirePermissions(leaveRoutePermissions.viewBalances)
  @ApiOperation({ summary: 'Query immutable 6-bucket leave transaction audit ledger' })
  @ApiResponse({ status: 200, description: 'Leave transactions retrieved successfully.' })
  async getTransactions(@Query() query: QueryLeaveTransactionsDto) {
    const data = await this.balanceService.getTransactions(query);
    return {
      success: true,
      message: 'Leave transactions retrieved successfully.',
      data,
    };
  }

  // =========================================================================
  // CALENDAR & REPORTS
  // =========================================================================
  @Get(leaveRoutePaths.getLeaveCalendar)
  @ApiOperation({ summary: 'Leave calendar view: see who is on leave on any date' })
  @ApiResponse({ status: 200, description: 'Leave calendar retrieved successfully.' })
  async getLeaveCalendar(@Query() query: QueryLeaveCalendarDto) {
    const data = await this.queryService.getLeaveCalendar(query);
    return {
      success: true,
      message: 'Leave calendar retrieved successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getLeaveReportSummary)
  @RequirePermissions(leaveRoutePermissions.viewReports)
  @ApiOperation({ summary: 'Leave consumption and balance reports across organization' })
  @ApiResponse({ status: 200, description: 'Leave report summary retrieved successfully.' })
  async getLeaveReportSummary(@Query() query: QueryLeaveReportDto) {
    const data = await this.queryService.getLeaveReportSummary(query);
    return {
      success: true,
      message: 'Leave report summary retrieved successfully.',
      data,
    };
  }
}
