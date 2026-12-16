import { userAssignmentsRoutes } from '../routes/user-assignments-http.routes';
import type { JwtPayload } from '../../auth/types/auth-session.types';
import { Body, Get, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AssignUserDepartmentsDto } from '../dto/assign-user-departments.dto';
import { AssignUserPermissionsDto } from '../dto/assign-user-permissions.dto';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { UserRoutesBase } from './user-base.controller';

export abstract class UserAssignmentsRoutes extends UserRoutesBase {
  @Put(userAssignmentsRoutes.replaceDepartmentsPath)
  @RequirePermissions(userAssignmentsRoutes.replaceDepartmentsPermission)
  @ApiOperation({
    summary: 'Assign user departments',
    description:
      'Replaces department assignments for the specified user. Enforces that exactly one department must be primary (isPrimary: true) when departments are assigned, or clears departments if empty. Prevents modifying Super Admin departments.',
  })
  @ApiParam({ name: 'id', description: 'User unique CUID' })
  @ApiResponse({
    status: 200,
    description: 'User departments updated successfully.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request - Invalid departments or not exactly one primary department.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden - Insufficient permissions or modifying Super Admin.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User not found.',
  })
  async replaceDepartments(
    @Param('id') id: string,
    @Body() dto: AssignUserDepartmentsDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const result = await this.userDepartmentAssignmentService.replaceDepartments(
      id,
      dto,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'User departments updated successfully',
      data: result,
    };
  }

  @Put(userAssignmentsRoutes.replacePermissionsPath)
  @RequirePermissions(userAssignmentsRoutes.replacePermissionsPermission)
  @ApiOperation({
    summary: 'Set direct permission overrides',
    description:
      'Replaces direct individual permission overrides (ALLOW / DENY) for the specified user. Enforces delegation authority on ALLOW grants, validates dataScope, requires optional reason, and prevents self-escalation or modifying Super Admin permissions.',
  })
  @ApiParam({ name: 'id', description: 'User unique CUID' })
  @ApiResponse({
    status: 200,
    description: 'User permission overrides updated successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - Invalid permissions or duplicate codes.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden - Insufficient permissions, granting unauthorized permissions, self-escalation, or modifying Super Admin.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User not found.',
  })
  async replacePermissions(
    @Param('id') id: string,
    @Body() dto: AssignUserPermissionsDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const result = await this.userPermissionAssignmentService.replacePermissions(
      id,
      dto,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'User permission overrides updated successfully',
      data: result,
    };
  }

  @Get(userAssignmentsRoutes.getEffectivePermissionsPath)
  @RequirePermissions(userAssignmentsRoutes.getEffectivePermissionsPermission)
  @ApiOperation({
    summary: 'Get user effective permissions',
    description:
      'Retrieves the effective permissions for the specified user, computed via the 5-tier precedence model (System Restrictions -> Direct DENY -> Direct ALLOW -> Role ALLOW with highest dataScope -> Default DENY). Inactive/deleted accounts return 0 permissions.',
  })
  @ApiParam({ name: 'id', description: 'User unique CUID' })
  @ApiResponse({
    status: 200,
    description: 'User effective permissions retrieved successfully.',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Insufficient permissions.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User not found or inaccessible.',
  })
  async getEffectivePermissions(
    @Param('id') id: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    const result = await this.userPermissionQueryService.getEffectivePermissions(
      id,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'User effective permissions retrieved successfully',
      data: result,
    };
  }
}
