import { catalogCourseSyllabusRoutes } from '../routes/catalog-course-syllabus.routes';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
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
import { CatalogCourseSyllabusService } from '../services/catalog-course-syllabus.service';
import { CatalogPageDto } from '../dto/catalog.dto';
import {
  SyllabusItemDto,
  SyllabusOrderDto,
  SyllabusOverrideDto,
  UpdateSyllabusItemDto,
} from '../dto/courses.dto';

const collections = [
  'syllabus/modules',
  'syllabus/modules/:moduleId/topics',
  'plans/:planId/syllabus/modules',
  'plans/:planId/syllabus/modules/:moduleId/topics',
];
interface SyllabusParams {
  courseId: string;
  planId?: string;
  moduleId?: string;
}
@ApiTags('Course syllabus')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(catalogCourseSyllabusRoutes.prefix)
export class CatalogCourseSyllabusController {
  constructor(private readonly syllabus: CatalogCourseSyllabusService) {}
  @Get(catalogCourseSyllabusRoutes.getEffectivePlanSyllabusPath)
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'get Effective Plan Syllabus' })
  getEffectivePlanSyllabus(
    @Param('courseId') courseId: string,
    @Param('planId') planId: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.effective(courseId, planId, actor);
  }
  @Patch(catalogCourseSyllabusRoutes.changePlanSyllabusOverridePath)
  @RequirePermissions(p.courseSyllabus)
  @ApiOperation({ summary: 'change Plan Syllabus Override' })
  changePlanSyllabusOverride(
    @Param('courseId') courseId: string,
    @Param('planId') planId: string,
    @Body() dto: SyllabusOverrideDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.override(courseId, planId, dto.enabled, actor);
  }
  @Get(collections.map((path) => path + '/archived'))
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'list Archived Syllabus' })
  listArchivedSyllabus(
    @Param() scope: SyllabusParams,
    @Query() query: CatalogPageDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.list(scope, query, actor, true);
  }
  @Get(collections)
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'list Syllabus' })
  listSyllabus(
    @Param() scope: SyllabusParams,
    @Query() query: CatalogPageDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.list(scope, query, actor);
  }
  @Get(collections.map((path) => path + '/archived/:id'))
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'Get an archived syllabus item' })
  archivedDetail(
    @Param() scope: SyllabusParams,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.detail(scope, id, actor, true);
  }

  @Get(collections.map((path) => path + '/:id'))
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'Get a syllabus item' })
  detail(
    @Param() scope: SyllabusParams,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.detail(scope, id, actor);
  }

  @Post(collections)
  @RequirePermissions(p.courseSyllabus)
  @ApiOperation({ summary: 'create Syllabus Item' })
  createSyllabusItem(
    @Param() scope: SyllabusParams,
    @Body() dto: SyllabusItemDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.create(scope, dto, actor);
  }
  @Put(collections.map((path) => path + '/order'))
  @RequirePermissions(p.courseSyllabus)
  @ApiOperation({ summary: 'reorder Syllabus' })
  reorderSyllabus(
    @Param() scope: SyllabusParams,
    @Body() dto: SyllabusOrderDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.reorder(scope, dto.ids, actor);
  }
  @Patch(collections.map((path) => path + '/:id'))
  @RequirePermissions(p.courseSyllabus)
  @ApiOperation({ summary: 'update Syllabus Item' })
  updateSyllabusItem(
    @Param() scope: SyllabusParams,
    @Param('id') id: string,
    @Body() dto: UpdateSyllabusItemDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.change(scope, id, actor, AuditAction.UPDATE, dto);
  }
  @Delete(collections.map((path) => path + '/:id'))
  @RequirePermissions(p.courseSyllabus, p.archive)
  @ApiOperation({ summary: 'archive Syllabus Item' })
  archiveSyllabusItem(
    @Param() scope: SyllabusParams,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.change(scope, id, actor, AuditAction.DELETE);
  }
  @Post(collections.map((path) => path + '/:id/restore'))
  @RequirePermissions(p.courseSyllabus, p.restore)
  @ApiOperation({ summary: 'restore Syllabus Item' })
  @HttpCode(200)
  restoreSyllabusItem(
    @Param() scope: SyllabusParams,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.syllabus.change(scope, id, actor, AuditAction.RESTORE);
  }
}
