import { Injectable } from '@nestjs/common';
import { UserCreateService } from '../services/user-create.service';
import { UserReadService } from '../services/user-read.service';
import { UserUpdateService } from '../services/user-update.service';
import { UserLifecycleService } from '../services/user-lifecycle.service';
import { UserRoleAssignmentService } from '../services/user-role-assignment.service';
import { UserDepartmentAssignmentService } from '../services/user-department-assignment.service';
import { UserPermissionAssignmentService } from '../services/user-permission-assignment.service';
import { UserPermissionQueryService } from '../services/user-permission-query.service';

@Injectable()
export abstract class UserRoutesBase {
  constructor(
    protected readonly userCreateService: UserCreateService,
    protected readonly userReadService: UserReadService,
    protected readonly userUpdateService: UserUpdateService,
    protected readonly userLifecycleService: UserLifecycleService,
    protected readonly userRoleAssignmentService: UserRoleAssignmentService,
    protected readonly userDepartmentAssignmentService: UserDepartmentAssignmentService,
    protected readonly userPermissionAssignmentService: UserPermissionAssignmentService,
    protected readonly userPermissionQueryService: UserPermissionQueryService,
  ) {}
}
