import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/types/auth-session.types';
import { LeaveHolidayService } from '../services/leave-holiday.service';
import { LeaveHolidayFeedService } from '../services/leave-holiday-feed.service';
import { CreateHolidayDto } from '../dto/create-holiday.dto';
import { UpdateHolidayDto } from '../dto/update-holiday.dto';
import { SyncGoogleHolidaysDto } from '../dto/sync-google-holidays.dto';
import { QueryHolidaysDto } from '../dto/query-leave.dto';
import { leaveRoutePaths, leaveRoutePermissions } from '../routes/leave.routes';

@ApiTags('Leave Management')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(leaveRoutePaths.base)
export class LeaveHolidayController {
  constructor(
    private readonly holidayService: LeaveHolidayService,
    private readonly holidayFeedService: LeaveHolidayFeedService,
  ) {}

  // =========================================================================
  // HOLIDAYS & WEEKLY-OFF POLICIES
  // =========================================================================
  @Post(leaveRoutePaths.createHoliday)
  @RequirePermissions(leaveRoutePermissions.manageHolidays)
  @ApiOperation({ summary: 'Create a holiday with deterministic scope' })
  @ApiResponse({ status: 201, description: 'Holiday created successfully.' })
  async createHoliday(
    @Body() dto: CreateHolidayDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.holidayService.createHoliday(dto, user.sub);
    return {
      success: true,
      message: 'Holiday created successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getHolidays)
  @ApiOperation({ summary: 'List holidays filtered by year and scope with 1-click Google Calendar links' })
  @ApiResponse({ status: 200, description: 'Holidays retrieved successfully.' })
  async getHolidays(@Query() query: QueryHolidaysDto) {
    const data = await this.holidayService.getHolidays(query);
    return {
      success: true,
      message: 'Holidays retrieved successfully.',
      data,
    };
  }

  @Get(leaveRoutePaths.getHolidaysIcsFeed)
  @ApiOperation({ summary: 'Export public company holidays as iCalendar (.ics) for Google Calendar synchronization' })
  @ApiResponse({ status: 200, description: 'iCalendar feed returned for Google Calendar subscription.' })
  async getHolidaysIcsFeed(
    @Query('year') year: string,
    @Res() res: Response,
  ) {
    const parsedYear = year ? parseInt(year, 10) : undefined;
    const icsContent = await this.holidayFeedService.getHolidaysIcsFeed(parsedYear);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="company-holidays.ics"');
    res.send(icsContent);
  }

  @Post(leaveRoutePaths.syncGoogleCalendarHolidays)
  @RequirePermissions(leaveRoutePermissions.manageHolidays)
  @ApiOperation({ summary: 'Synchronize / populate standard government gazetted holidays for a year' })
  @ApiResponse({ status: 200, description: 'Government holidays synchronized successfully.' })
  async syncGoogleCalendarHolidays(
    @Body() dto: SyncGoogleHolidaysDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const result = await this.holidayFeedService.syncGoogleCalendarHolidays(dto, user.sub);
    return {
      success: true,
      message: result.message,
      data: result,
    };
  }

  @Patch(leaveRoutePaths.updateHoliday)
  @RequirePermissions(leaveRoutePermissions.manageHolidays)
  @ApiOperation({ summary: 'Customize, update, or pass/toggle status of an existing holiday' })
  @ApiResponse({ status: 200, description: 'Holiday updated successfully.' })
  @ApiResponse({ status: 404, description: 'Holiday not found.' })
  async updateHoliday(
    @Param('id') id: string,
    @Body() dto: UpdateHolidayDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.holidayService.updateHoliday(id, dto, user.sub);
    return {
      success: true,
      message: `Holiday "${data.name}" updated successfully.`,
      data,
    };
  }

  @Delete(leaveRoutePaths.deleteHoliday)
  @RequirePermissions(leaveRoutePermissions.manageHolidays)
  @ApiOperation({ summary: 'Delete a holiday' })
  @ApiResponse({ status: 200, description: 'Holiday deleted successfully.' })
  async deleteHoliday(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.holidayService.deleteHoliday(id, user.sub);
    return {
      success: true,
      message: data.message,
      data: null,
    };
  }
}
