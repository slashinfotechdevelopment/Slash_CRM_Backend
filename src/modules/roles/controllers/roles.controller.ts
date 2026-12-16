import { rolesRoutes } from '../routes/roles.routes';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RoleLifecycleService } from '../services/role-lifecycle.service';
import { RoleQueryRepository } from '../repositories/role-query.repository';
import { RoleGrantService } from '../services/role-grant.service';
import { CreateRoleDto } from '../dto/create-role.dto';
import { UpdateRoleDto } from '../dto/update-role.dto';
import { AssignPermissionsDto } from '../dto/assign-permissions.dto';
import { PermissionAssignmentItemDto } from '../dto/permission-assignment-item.dto';
import { RoleQueryDto } from '../dto/role-query.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../../auth/types/auth-session.types';

@ApiTags('Roles')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(rolesRoutes.prefix)
export class RolesController {
  constructor(
    private readonly roleLifecycleService: RoleLifecycleService,
    private readonly roleQueryRepository: RoleQueryRepository,
    private readonly roleGrantService: RoleGrantService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions(rolesRoutes.createPermission)
  @ApiOperation({
    summary: 'Create a new custom role',
    description: 'Creates a custom role with optional initial permissions and data scopes.',
  })
  @ApiResponse({ status: 201, description: 'Role created successfully.' })
  @ApiResponse({ status: 403, description: 'Cannot delegate permissions you do not possess.' })
  @ApiResponse({ status: 409, description: 'Role code already exists.' })
  async create(
    @Body() dto: CreateRoleDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.roleLifecycleService.create(dto, user.sub, user.userType);
    return {
      success: true,
      message: 'Role created successfully.',
      data,
    };
  }

  @Get()
  @RequirePermissions(rolesRoutes.findAllPermission)
  @ApiOperation({
    summary: 'List roles with pagination and search',
    description: 'Excludes soft-deleted roles by default. Shows user and permission counts.',
  })
  @ApiResponse({ status: 200, description: 'Roles retrieved successfully.' })
  async findAll(@Query() query: RoleQueryDto) {
    const data = await this.roleQueryRepository.findAll(query);
    return {
      success: true,
      message: 'Roles retrieved successfully.',
      data,
    };
  }

  @Get(rolesRoutes.findOnePath)
  @RequirePermissions(rolesRoutes.findOnePermission)
  @ApiOperation({ summary: 'Get role details and assigned permissions' })
  @ApiResponse({ status: 200, description: 'Role details retrieved.' })
  @ApiResponse({ status: 404, description: 'Role not found or deleted.' })
  async findOne(@Param('id') id: string) {
    const data = await this.roleQueryRepository.findOne(id);
    return {
      success: true,
      message: 'Role details retrieved successfully.',
      data,
    };
  }

  @Patch(rolesRoutes.updatePath)
  @RequirePermissions(rolesRoutes.updatePermission)
  @ApiOperation({ summary: 'Update role name, description, or status' })
  @ApiResponse({ status: 200, description: 'Role updated successfully.' })
  @ApiResponse({ status: 403, description: 'Only Super Admin can modify system roles.' })
  @ApiResponse({ status: 404, description: 'Role not found.' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.roleLifecycleService.update(id, dto, user.sub, user.userType);
    return {
      success: true,
      message: 'Role updated successfully.',
      data,
    };
  }

  @Delete(rolesRoutes.removePath)
  @RequirePermissions(rolesRoutes.removePermission)
  @ApiOperation({
    summary: 'Soft delete role',
    description: 'Cannot delete protected system roles or roles currently assigned to active users.',
  })
  @ApiResponse({ status: 200, description: 'Role soft deleted successfully.' })
  @ApiResponse({ status: 400, description: 'Role is system protected or assigned to active users.' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const result = await this.roleLifecycleService.remove(id, user.sub, user.userType);
    return {
      success: true,
      message: result.message,
    };
  }

  @Patch(rolesRoutes.restorePath)
  @RequirePermissions(rolesRoutes.restorePermission)
  @ApiOperation({
    summary: 'Restore a soft-deleted custom role',
    description: 'Restricted to Super Admin. Restores only eligible custom roles.',
  })
  @ApiResponse({ status: 200, description: 'Role restored successfully.' })
  @ApiResponse({ status: 400, description: 'Role is not deleted or is a protected system role.' })
  @ApiResponse({ status: 403, description: 'Only Super Admin can restore roles.' })
  @ApiResponse({ status: 404, description: 'Role not found.' })
  async restore(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.roleLifecycleService.restore(id, user.sub, user.userType);
    return {
      success: true,
      message: 'Role restored successfully.',
      data,
    };
  }

  @Get(rolesRoutes.getPermissionsPath)
  @RequirePermissions(rolesRoutes.getPermissionsPermission)
  @ApiOperation({ summary: 'Get all permissions assigned to a role' })
  @ApiResponse({ status: 200, description: 'Role permissions retrieved.' })
  async getPermissions(@Param('id') id: string) {
    const data = await this.roleGrantService.getRolePermissions(id);
    return {
      success: true,
      message: 'Role permissions retrieved successfully.',
      data,
    };
  }

  @Put(rolesRoutes.replacePermissionsPath)
  @RequirePermissions(rolesRoutes.replacePermissionsPermission)
  @ApiOperation({
    summary: 'Replace all permissions assigned to a role',
    description: 'Atomically replaces role permission mappings. Enforces delegation authority for non-Super Admin callers.',
  })
  @ApiResponse({ status: 200, description: 'Role permissions replaced successfully.' })
  @ApiResponse({ status: 403, description: 'Cannot delegate permissions you do not possess.' })
  async replacePermissions(
    @Param('id') id: string,
    @Body() dto: AssignPermissionsDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.roleGrantService.replacePermissions(
      id,
      dto,
      user.sub,
      user.userType,
    );
    return {
      success: true,
      message: 'Role permissions replaced successfully.',
      data,
    };
  }

  @Post(rolesRoutes.addPermissionPath)
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(rolesRoutes.addPermissionPermission)
  @ApiOperation({ summary: 'Add or update a single permission assignment for a role' })
  @ApiResponse({ status: 200, description: 'Permission assigned to role.' })
  @ApiResponse({ status: 403, description: 'Cannot delegate permissions you do not possess.' })
  async addPermission(
    @Param('id') id: string,
    @Body() dto: PermissionAssignmentItemDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const data = await this.roleGrantService.addPermission(
      id,
      dto,
      user.sub,
      user.userType,
    );
    return {
      success: true,
      message: 'Permission assigned to role successfully.',
      data,
    };
  }

  @Delete(rolesRoutes.removePermissionPath)
  @RequirePermissions(rolesRoutes.removePermissionPermission)
  @ApiOperation({ summary: 'Remove a single permission assignment from a role' })
  @ApiResponse({ status: 200, description: 'Permission removed from role.' })
  @ApiResponse({ status: 403, description: 'Cannot remove permissions from Super Admin role.' })
  async removePermission(
    @Param('id') id: string,
    @Param('permissionId') permissionId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const result = await this.roleGrantService.removePermission(
      id,
      permissionId,
      user.sub,
      user.userType,
    );
    return {
      success: true,
      message: result.message,
    };
  }
}
