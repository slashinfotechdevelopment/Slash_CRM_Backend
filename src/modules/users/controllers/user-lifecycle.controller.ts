import { userLifecycleRoutes } from '../routes/user-lifecycle-http.routes';
import type { JwtPayload } from '../../auth/types/auth-session.types';
import { BadRequestException, Body, Delete, HttpCode, HttpStatus, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AssignUserRolesDto } from '../dto/assign-user-roles.dto';
import { RestoreUserDto } from '../dto/restore-user.dto';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { UserAssignmentsRoutes } from './user-assignments.controller';

export abstract class UserLifecycleRoutes extends UserAssignmentsRoutes {
  @Delete(userLifecycleRoutes.removePath)
  @RequirePermissions(userLifecycleRoutes.removePermission)
  @ApiOperation({
    summary: 'Soft-delete a user account',
    description:
      'Soft-deletes a user account by setting deletedAt and deletedBy. Immediately revokes all active sessions, invalidates refresh tokens, and excludes the record from normal queries. Protected against deleting the last active Super Admin.',
  })
  @ApiParam({ name: 'id', description: 'User unique CUID' })
  @ApiResponse({
    status: 200,
    description: 'User deleted successfully.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request - Self-deletion, already deleted, or attempt to delete the last active Super Admin.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden - Insufficient permissions or Admin attempting to delete Super Admin.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User does not exist.',
  })
  async remove(
    @Param('id') id: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    const result = await this.userLifecycleService.remove(
      id,
      actor?.sub,
      actor?.userType,
    );
    return {
      success: true,
      message: result.message,
    };
  }

  @Post(userLifecycleRoutes.restoreByIdentifierPath)
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(userLifecycleRoutes.restoreByIdentifierPermission)
  @ApiOperation({
    summary: 'Restore a soft-deleted user by identifier (ID, employee code, or email)',
    description:
      'Restores a soft-deleted user using their CUID, employee code (userCode, e.g. EMP049), or email address.',
  })
  @ApiResponse({
    status: 200,
    description: 'User restored successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - Missing identifier or user is not deleted.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User does not exist.',
  })
  async restoreByIdentifier(
    @Body() dto: RestoreUserDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const identifier = dto.identifier || dto.userCode || dto.email;
    if (!identifier) {
      throw new BadRequestException(
        'identifier, userCode, or email is required to restore a user.',
      );
    }

    const user = await this.userLifecycleService.restore(
      identifier,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'User restored successfully',
      data: user,
    };
  }

  @Patch(userLifecycleRoutes.restorePath)
  @RequirePermissions(userLifecycleRoutes.restorePermission)
  @ApiOperation({
    summary: 'Restore a soft-deleted user account',
    description:
      'Restores an eligible soft-deleted user account by clearing deletedAt and deletedBy. :id parameter accepts User CUID, Employee Code (userCode, e.g. EMP049), or Email.',
  })
  @ApiParam({
    name: 'id',
    description: 'User unique CUID, Employee Code (userCode), or Email address',
    example: 'EMP049',
  })
  @ApiResponse({
    status: 200,
    description: 'User restored successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - User is not deleted.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden - Insufficient permissions or Admin attempting to restore Super Admin.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User does not exist.',
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict - Email, phone, or employee number is now used by another active account.',
  })
  async restore(
    @Param('id') id: string,
    @Body() dto: RestoreUserDto = {},
    @CurrentUser() actor: JwtPayload,
  ) {
    const identifier =
      id && id !== 'restore' ? id : dto.identifier || dto.userCode || dto.email;
    if (!identifier) {
      throw new BadRequestException(
        'User ID, employee code, or email identifier is required.',
      );
    }

    const user = await this.userLifecycleService.restore(
      identifier,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'User restored successfully',
      data: user,
    };
  }

  @Put(userLifecycleRoutes.replaceRolesPath)
  @RequirePermissions(userLifecycleRoutes.replaceRolesPermission)
  @ApiOperation({
    summary: 'Replace user roles',
    description:
      'Replaces all role assignments for the specified user. Enforces delegation authority, rejects inactive/deleted roles and SUPER_ADMIN role assignment, and protects Super Admin accounts.',
  })
  @ApiParam({ name: 'id', description: 'User unique CUID' })
  @ApiResponse({
    status: 200,
    description: 'User roles replaced successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - Validation failed or invalid roles.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden - Insufficient permissions, unauthorized delegation, self-escalation, or modifying Super Admin.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User not found.',
  })
  async replaceRoles(
    @Param('id') id: string,
    @Body() dto: AssignUserRolesDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const result = await this.userRoleAssignmentService.replaceRoles(
      id,
      dto,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'User roles updated successfully',
      data: result,
    };
  }

  @Post(userLifecycleRoutes.addRolesPath)
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(userLifecycleRoutes.addRolesPermission)
  @ApiOperation({
    summary: 'Add roles to user',
    description:
      'Adds one or more roles to the specified user without removing existing assignments. Enforces delegation authority and protects Super Admin accounts.',
  })
  @ApiParam({ name: 'id', description: 'User unique CUID' })
  @ApiResponse({
    status: 200,
    description: 'Roles added to user successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - Validation failed or invalid roles.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden - Insufficient permissions, unauthorized delegation, self-escalation, or modifying Super Admin.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User not found.',
  })
  async addRoles(
    @Param('id') id: string,
    @Body() dto: AssignUserRolesDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const result = await this.userRoleAssignmentService.addRoles(
      id,
      dto,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'Roles added to user successfully',
      data: result,
    };
  }

  @Delete(userLifecycleRoutes.removeRolePath)
  @RequirePermissions(userLifecycleRoutes.removeRolePermission)
  @ApiOperation({
    summary: 'Remove role from user',
    description:
      'Removes a specific role assignment (by role ID or role code) from the specified user. Prevents self-modification and Super Admin role removal by ordinary Admins.',
  })
  @ApiParam({ name: 'id', description: 'User unique CUID' })
  @ApiParam({ name: 'roleId', description: 'Role CUID or role code' })
  @ApiResponse({
    status: 200,
    description: 'Role removed from user successfully.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden - Insufficient permissions, self-modification, or modifying Super Admin.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User, role, or role assignment not found.',
  })
  async removeRole(
    @Param('id') id: string,
    @Param('roleId') roleId: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    const result = await this.userRoleAssignmentService.removeRole(
      id,
      roleId,
      actor?.sub,
      actor?.userType,
    );
    return {
      success: true,
      message: result.message,
    };
  }
}
