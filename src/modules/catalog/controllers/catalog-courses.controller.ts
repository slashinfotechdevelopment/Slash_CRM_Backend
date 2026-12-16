import { catalogCoursesRoutes } from '../routes/catalog-courses.routes';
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
import { AuditAction, OfferingType } from '../../../generated/prisma/enums';
import {
  catalogPermissions as p,
  type CatalogActor,
} from '../services/catalog-access.service';
import { CatalogCoursesService } from '../services/catalog-courses.service';
import { CatalogOfferingsService } from '../services/catalog-offerings.service';
import { OfferingStatusDto, OfferingTechnologiesDto } from '../dto/catalog.dto';
import {
  CourseQueryDto,
  CreateCourseDto,
  UpdateCourseDto,
} from '../dto/courses.dto';
@ApiTags('Courses')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(catalogCoursesRoutes.prefix)
export class CatalogCoursesController {
  constructor(
    private readonly courses: CatalogCoursesService,
    private readonly offerings: CatalogOfferingsService,
  ) {}
  @Get()
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'list Courses' })
  listCourses(
    @Query() query: CourseQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.courses.list(query, actor, false);
  }
  @Get(catalogCoursesRoutes.listArchivedCoursesPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'list Archived Courses' })
  listArchivedCourses(
    @Query() query: CourseQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.courses.list(query, actor, true);
  }
  @Get(catalogCoursesRoutes.getArchivedCoursePath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'get Archived Course' })
  getArchivedCourse(
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.courses.detail(id, actor, true);
  }
  @Get(catalogCoursesRoutes.getCoursePath)
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'get Course' })
  getCourse(@Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.courses.detail(id, actor, false);
  }
  @Post()
  @RequirePermissions(p.courses)
  @ApiOperation({ summary: 'create Course' })
  createCourse(
    @Body() dto: CreateCourseDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.courses.create(dto, actor);
  }
  @Patch(catalogCoursesRoutes.updateCoursePath)
  @RequirePermissions(p.courses)
  @ApiOperation({ summary: 'update Course' })
  updateCourse(
    @Param('id') id: string,
    @Body() dto: UpdateCourseDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.courses.update(id, dto, actor);
  }
  @Patch(catalogCoursesRoutes.changeCourseStatusPath)
  @RequirePermissions(p.courses)
  @ApiOperation({ summary: 'change Course Status' })
  changeCourseStatus(
    @Param('id') id: string,
    @Body() dto: OfferingStatusDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.courses.transition(
      id,
      actor,
      AuditAction.STATUS_CHANGE,
      dto.status,
    );
  }
  @Put(catalogCoursesRoutes.replaceCourseTechnologiesPath)
  @RequirePermissions(p.courses)
  @ApiOperation({ summary: 'replace Course Technologies' })
  replaceCourseTechnologies(
    @Param('id') id: string,
    @Body() dto: OfferingTechnologiesDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.offerings.mapTechnologies(
      id,
      dto.technologyIds,
      actor,
      OfferingType.COURSE,
    );
  }
  @Delete(catalogCoursesRoutes.archiveCoursePath)
  @RequirePermissions(p.courses, p.archive)
  @ApiOperation({ summary: 'archive Course' })
  archiveCourse(@Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.courses.transition(id, actor, AuditAction.DELETE);
  }
  @Post(catalogCoursesRoutes.restoreCoursePath)
  @RequirePermissions(p.courses, p.restore)
  @ApiOperation({ summary: 'restore Course' })
  @HttpCode(200)
  restoreCourse(@Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.courses.transition(id, actor, AuditAction.RESTORE);
  }
}
