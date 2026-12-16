import { catalogCoursePlansRoutes } from '../routes/catalog-course-plans.routes';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { AuditAction } from '../../../generated/prisma/enums';
import {
  catalogPermissions as p,
  type CatalogActor,
} from '../services/catalog-access.service';
import { CatalogCoursePlansService } from '../services/catalog-course-plans.service';
import { OfferingStatusDto } from '../dto/catalog.dto';
import {
  CoursePlanQueryDto,
  CreateCoursePlanDto,
  UpdateCoursePlanDto,
} from '../dto/courses.dto';
@ApiTags('Course plans')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(catalogCoursePlansRoutes.prefix)
export class CatalogCoursePlansController {
  constructor(private readonly plans: CatalogCoursePlansService) { }
  @Get()
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'list Course Plans' })
  listCoursePlans(
    @Param('courseId') courseId: string,
    @Query() query: CoursePlanQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.list(courseId, query, actor);
  }
  @Get(catalogCoursePlansRoutes.listArchivedCoursePlansPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'list Archived Course Plans' })
  listArchivedCoursePlans(
    @Param('courseId') courseId: string,
    @Query() query: CoursePlanQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.list(courseId, query, actor, true);
  }
  @Get(catalogCoursePlansRoutes.getArchivedCoursePlanPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'get Archived Course Plan' })
  getArchivedCoursePlan(
    @Param('courseId') courseId: string,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.detail(courseId, id, actor, true);
  }
  @Get(catalogCoursePlansRoutes.getCoursePlanPath)
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'get Course Plan' })
  getCoursePlan(
    @Param('courseId') courseId: string,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.detail(courseId, id, actor);
  }
  @Post()
  @RequirePermissions(p.coursePlans)
  @ApiOperation({ summary: 'create Course Plan' })
  createCoursePlan(
    @Param('courseId') courseId: string,
    @Body() dto: CreateCoursePlanDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.create(courseId, dto, actor);
  }
  @Patch(catalogCoursePlansRoutes.updateCoursePlanPath)
  @RequirePermissions(p.coursePlans)
  @ApiOperation({ summary: 'update Course Plan' })
  updateCoursePlan(
    @Param('courseId') courseId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCoursePlanDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.update(courseId, id, dto, actor);
  }
  @Patch(catalogCoursePlansRoutes.changeCoursePlanStatusPath)
  @RequirePermissions(p.coursePlans)
  @ApiOperation({ summary: 'change Course Plan Status' })
  changeCoursePlanStatus(
    @Param('courseId') courseId: string,
    @Param('id') id: string,
    @Body() dto: OfferingStatusDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.transition(
      courseId,
      id,
      actor,
      AuditAction.STATUS_CHANGE,
      dto.status,
    );  
  }
  @Delete(catalogCoursePlansRoutes.archiveCoursePlanPath)
  @RequirePermissions(p.coursePlans, p.archive)
  @ApiOperation({ summary: 'archive Course Plan' })
  archiveCoursePlan(
    @Param('courseId') courseId: string,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.transition(courseId, id, actor, AuditAction.DELETE);
  }
  @Post(catalogCoursePlansRoutes.restoreCoursePlanPath)
  @RequirePermissions(p.coursePlans, p.restore)
  @ApiOperation({ summary: 'restore Course Plan' })
  @HttpCode(200)
  restoreCoursePlan(
    @Param('courseId') courseId: string,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.transition(courseId, id, actor, AuditAction.RESTORE);
  }
}
