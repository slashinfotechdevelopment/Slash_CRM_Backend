import { userAccountsRoutes } from '../routes/user-accounts-http.routes';
import type { JwtPayload } from '../../auth/types/auth-session.types';
import { Body, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { CreateUserDto } from '../dto/create-user.dto';
import { UserQueryDto } from '../dto/user-query.dto';
import { UpdateUserDto } from '../dto/update-user.dto';
import { UpdateUserStatusDto } from '../dto/update-user-status.dto';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { UserLifecycleRoutes } from './user-lifecycle.controller';

export abstract class UserAccountsRoutes extends UserLifecycleRoutes {
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions(userAccountsRoutes.createPermission)
  @ApiOperation({
    summary: 'Create user',
    description:
      'Creates an employee with optional role and department assignments. Enforces delegation authority, allocates an EMP code, and dispatches an email verification OTP.',
  })
  @ApiResponse({
    status: 201,
    description: 'User created successfully and email verification dispatched.',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - Validation failed or incompatible profile data.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden - Insufficient permissions, unauthorized user type, or delegation escalation attempt.',
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict - Email, phone, or employee number already exists.',
  })
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const user = await this.userCreateService.create(
      dto,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message:
        'User created successfully. A verification code has been sent to their email.',
      data: user,
    };
  }

  @Get()
  @RequirePermissions(userAccountsRoutes.findAllPermission)
  @ApiOperation({
    summary: 'List users with search, filters, and pagination',
    description:
      'Retrieves a paginated list of non-deleted users. Supports search by name, email, or userCode, filtering by user type, role, department, status, email verification status, and creation date range. Automatically enforces the caller’s data scope in database queries.',
  })
  @ApiResponse({
    status: 200,
    description: 'Users retrieved successfully with pagination metadata.',
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request - Invalid query parameters or date range.',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Insufficient permissions.',
  })
  async findAll(
    @Query() query: UserQueryDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const result = await this.userReadService.findAll(
      query,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'Users retrieved successfully',
      data: result,
    };
  }

  @Get(userAccountsRoutes.getMePath)
  @ApiOperation({
    summary: 'Get current user profile',
    description:
      'Retrieves the complete user details, assigned roles, effective permissions, and departments for the currently authenticated user.',
  })
  @ApiResponse({
    status: 200,
    description: 'Current user details retrieved successfully.',
  })
  async getMe(@CurrentUser() actor: JwtPayload) {
    const user = await this.userReadService.findOne(
      actor?.sub,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'Profile retrieved successfully',
      data: user,
    };
  }

  @Patch(userAccountsRoutes.updateMePath)
  @ApiOperation({
    summary: 'Update current user profile (Edit Profile)',
    description:
      'Allows the currently logged in user to update their own name, phone, avatar (profileMediaId), and permitted profile fields without requiring admin permissions.',
  })
  @ApiResponse({
    status: 200,
    description: 'Profile updated successfully.',
  })
  async updateMe(
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const user = await this.userUpdateService.update(
      actor?.sub,
      dto,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'Profile updated successfully',
      data: user,
    };
  }

  @Get(userAccountsRoutes.findOnePath)
  @RequirePermissions(userAccountsRoutes.findOnePermission)
  @ApiOperation({
    summary: 'Get complete user details by ID',
    description:
      'Retrieves detailed user information, user type, type-specific profiles (employee or client), assigned roles, effective permissions, and primary/secondary departments. Enforces data scope isolation and hides Super Admin accounts from ordinary Admins.',
  })
  @ApiParam({ name: 'id', description: 'User unique CUID' })
  @ApiResponse({
    status: 200,
    description: 'User details retrieved successfully.',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Insufficient permissions.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User does not exist, is soft-deleted, or out of scope.',
  })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    const user = await this.userReadService.findOne(
      id,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'User details retrieved successfully',
      data: user,
    };
  }

  @Patch(userAccountsRoutes.updatePath)
  @RequirePermissions(userAccountsRoutes.updatePermission)
  @ApiOperation({
    summary: 'Update permitted user and profile fields',
    description:
      'Partially updates permitted common user fields (name, phone, profileMediaId) and type-specific profile fields. Strictly prevents modification of immutable identifiers (id, userCode, email, userTypeId, status, roles, departments). Enforces uniqueness and prevents circular reporting.',
  })
  @ApiParam({ name: 'id', description: 'User unique CUID' })
  @ApiResponse({
    status: 200,
    description: 'User updated successfully.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request - Validation error, self-reporting, or incompatible profile payload.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden - Insufficient permissions or attempting to modify Super Admin accounts.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User does not exist or is soft-deleted.',
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict - Phone number or employee number is already in use by another user.',
  })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const user = await this.userUpdateService.update(
      id,
      dto,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: 'User updated successfully',
      data: user,
    };
  }

  @Patch(userAccountsRoutes.updateStatusPath)
  @RequirePermissions(userAccountsRoutes.updateStatusPermission)
  @ApiOperation({
    summary: 'Change user account status (ACTIVE / INACTIVE)',
    description:
      'Activates or deactivates a user account. Deactivation immediately revokes all active sessions, invalidates refresh tokens, and blocks active access tokens. Protected against deactivating the last active Super Admin via transactional row locking.',
  })
  @ApiParam({ name: 'id', description: 'User unique CUID' })
  @ApiResponse({
    status: 200,
    description: 'User status updated successfully.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request - Self-deactivation or attempt to deactivate the last active Super Admin.',
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden - Insufficient permissions or Admin attempting to change Super Admin status.',
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found - User does not exist or is soft-deleted.',
  })
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const user = await this.userLifecycleService.updateStatus(
      id,
      dto,
      actor?.sub,
      actor?.userType,
    );

    return {
      success: true,
      message: `User status changed to ${dto.status} successfully.`,
      data: user,
    };
  }
}
