import { catalogLookupsRoutes } from '../routes/catalog-lookups.routes';
import { InternshipPlanQueryDto } from '../dto/internships.dto';
import { CatalogInternshipsService } from '../services/catalog-internships.service';
import { CatalogInternshipPlansService } from '../services/catalog-internship-plans.service';
import { CatalogCoursesService } from '../services/catalog-courses.service';
import { CatalogCoursePlansService } from '../services/catalog-course-plans.service';
import { CoursePlanQueryDto } from '../dto/courses.dto';
import { Param } from '@nestjs/common';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import {
  catalogPermissions,
  type CatalogActor,
} from '../services/catalog-access.service';
import { CatalogMastersService } from '../services/catalog-masters.service';
import { CatalogOfferingsService } from '../services/catalog-offerings.service';
import { CatalogMaster, CatalogPageDto } from '../dto/catalog.dto';

@ApiTags('Catalog lookups')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions(catalogPermissions.select)
@Controller(catalogLookupsRoutes.prefix)
export class CatalogLookupsController {
  constructor(
    private readonly masters: CatalogMastersService,
    private readonly offerings: CatalogOfferingsService,
    private readonly courses: CatalogCoursesService,
    private readonly plans: CatalogCoursePlansService,
    private readonly internships: CatalogInternshipsService,
    private readonly internshipPlans: CatalogInternshipPlansService,
  ) {}

  @Get(catalogLookupsRoutes.categoriesPath)
  @ApiOperation({ summary: 'Select an active service category' })
  categories(
    @Query() query: CatalogPageDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.lookup(CatalogMaster.Categories, query, actor);
  }

  @Get(catalogLookupsRoutes.technologiesPath)
  @ApiOperation({ summary: 'Select an active technology category' })
  technologies(
    @Query() query: CatalogPageDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.lookup(CatalogMaster.Technologies, query, actor);
  }

  @Get(catalogLookupsRoutes.developmentPath)
  @ApiOperation({ summary: 'Select an active development offering' })
  development(
    @Query() query: CatalogPageDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.offerings.lookup(query, actor);
  }

  @Get(catalogLookupsRoutes.departmentsPath)
  @ApiOperation({ summary: 'Select an eligible active department' })
  departments(
    @Query() query: CatalogPageDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.offerings.departments(query, actor);
  }
  @Get(catalogLookupsRoutes.selectCoursesPath)
  @ApiOperation({ summary: 'Select an active course' })
  selectCourses(
    @Query() query: CatalogPageDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.courses.lookup(query, actor);
  }

  @Get(catalogLookupsRoutes.selectCoursePlansPath)
  @ApiOperation({ summary: 'Select active plans for an eligible course' })
  selectCoursePlans(
    @Param('courseId') courseId: string,
    @Query() query: CoursePlanQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.list(courseId, query, actor, false, true);
  }
  @Get(catalogLookupsRoutes.internshipLookupPath)
  @RequirePermissions(catalogPermissions.select)
  internshipLookup(@Query() query: CatalogPageDto, @CurrentUser() actor: CatalogActor) {
    return this.internships.lookup(query, actor);
  }

  @Get(catalogLookupsRoutes.internshipPlanLookupPath)
  @RequirePermissions(catalogPermissions.select)
  internshipPlanLookup(@Param('id') id: string, @Query() query: InternshipPlanQueryDto, @CurrentUser() actor: CatalogActor) {
    return this.internshipPlans.list(id, query, actor, false, true);
  }
}
