import { catalogInternshipsRoutes } from '../routes/catalog-internships.routes';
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
import { CatalogInternshipsService } from '../services/catalog-internships.service';
import { CatalogOfferingsService } from '../services/catalog-offerings.service';
import { OfferingStatusDto, OfferingTechnologiesDto } from '../dto/catalog.dto';
import {
  CreateInternshipDto,
  UpdateInternshipDto,
} from '../dto/internships.dto';
import { CourseQueryDto } from '../dto/courses.dto';
@ApiTags('Internships')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(catalogInternshipsRoutes.prefix)
export class CatalogInternshipsController {
  constructor(
    private readonly internships: CatalogInternshipsService,
    private readonly offerings: CatalogOfferingsService,
  ) {}
  @Get()
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'list Internships' })
  listInternships(
    @Query() query: CourseQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.internships.list(query, actor, false);
  }
  @Get(catalogInternshipsRoutes.listArchivedInternshipsPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'list Archived Internships' })
  listArchivedInternships(
    @Query() query: CourseQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.internships.list(query, actor, true);
  }
  @Get(catalogInternshipsRoutes.getArchivedInternshipPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'get Archived Internship' })
  getArchivedInternship(
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.internships.detail(id, actor, true);
  }
  @Get(catalogInternshipsRoutes.getInternshipPath)
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'get Internship' })
  getInternship(@Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.internships.detail(id, actor, false);
  }
  @Post()
  @RequirePermissions(p.internships)
  @ApiOperation({ summary: 'create Internship' })
  createInternship(
    @Body() dto: CreateInternshipDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.internships.create(dto, actor);
  }
  @Patch(catalogInternshipsRoutes.updateInternshipPath)
  @RequirePermissions(p.internships)
  @ApiOperation({ summary: 'update Internship' })
  updateInternship(
    @Param('id') id: string,
    @Body() dto: UpdateInternshipDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.internships.update(id, dto, actor);
  }
  @Patch(catalogInternshipsRoutes.changeInternshipStatusPath)
  @RequirePermissions(p.internships)
  @ApiOperation({ summary: 'change Internship Status' })
  changeInternshipStatus(
    @Param('id') id: string,
    @Body() dto: OfferingStatusDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.internships.transition(
      id,
      actor,
      AuditAction.STATUS_CHANGE,
      dto.status,
    );
  }
  @Put(catalogInternshipsRoutes.replaceInternshipTechnologiesPath)
  @RequirePermissions(p.internships)
  @ApiOperation({ summary: 'replace Internship Technologies' })
  replaceInternshipTechnologies(
    @Param('id') id: string,
    @Body() dto: OfferingTechnologiesDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.offerings.mapTechnologies(
      id,
      dto.technologyIds,
      actor,
      OfferingType.INTERNSHIP,
    );
  }
  @Delete(catalogInternshipsRoutes.archiveInternshipPath)
  @RequirePermissions(p.internships, p.archive)
  @ApiOperation({ summary: 'archive Internship' })
  archiveInternship(@Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.internships.transition(id, actor, AuditAction.DELETE);
  }
  @Post(catalogInternshipsRoutes.restoreInternshipPath)
  @RequirePermissions(p.internships, p.restore)
  @ApiOperation({ summary: 'restore Internship' })
  @HttpCode(200)
  restoreInternship(@Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.internships.transition(id, actor, AuditAction.RESTORE);
  }
}
