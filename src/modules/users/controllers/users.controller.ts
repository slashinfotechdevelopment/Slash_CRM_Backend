import { usersRoutes } from '../routes/users.routes';
import { Controller, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { UserAccountsRoutes } from './user-accounts.controller';

@ApiTags('Users')
@ApiBearerAuth()
@Controller(usersRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class UsersController extends UserAccountsRoutes {}
