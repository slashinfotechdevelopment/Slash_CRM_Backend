import { catalogInternshipPlansRoutes } from '../routes/catalog-internship-plans.routes';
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
import { CatalogInternshipPlansService } from '../services/catalog-internship-plans.service';
import { OfferingStatusDto } from '../dto/catalog.dto';
import {
  InternshipPlanQueryDto,
  CreateInternshipPlanDto,
  UpdateInternshipPlanDto,
} from '../dto/internships.dto';
@ApiTags('Internship plans')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(catalogInternshipPlansRoutes.prefix)
export class CatalogInternshipPlansController {
  constructor(private readonly plans: CatalogInternshipPlansService) {}
  @Get()
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'list Internship Plans' })
  listInternshipPlans(
    @Param('internshipId') internshipId: string,
    @Query() query: InternshipPlanQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.list(internshipId, query, actor);
  }
  @Get(catalogInternshipPlansRoutes.listArchivedInternshipPlansPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'list Archived Internship Plans' })
  listArchivedInternshipPlans(
    @Param('internshipId') internshipId: string,
    @Query() query: InternshipPlanQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.list(internshipId, query, actor, true);
  }
  @Get(catalogInternshipPlansRoutes.getArchivedInternshipPlanPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'get Archived Internship Plan' })
  getArchivedInternshipPlan(
    @Param('internshipId') internshipId: string,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.detail(internshipId, id, actor, true);
  }
  @Get(catalogInternshipPlansRoutes.getInternshipPlanPath)
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'get Internship Plan' })
  getInternshipPlan(
    @Param('internshipId') internshipId: string,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.detail(internshipId, id, actor);
  }
  @Post()
  @RequirePermissions(p.internshipPlans)
  @ApiOperation({ summary: 'create Internship Plan' })
  createInternshipPlan(
    @Param('internshipId') internshipId: string,
    @Body() dto: CreateInternshipPlanDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.create(internshipId, dto, actor);
  }
  @Patch(catalogInternshipPlansRoutes.updateInternshipPlanPath)
  @RequirePermissions(p.internshipPlans)
  @ApiOperation({ summary: 'update Internship Plan' })
  updateInternshipPlan(
    @Param('internshipId') internshipId: string,
    @Param('id') id: string,
    @Body() dto: UpdateInternshipPlanDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.update(internshipId, id, dto, actor);
  }
  @Patch(catalogInternshipPlansRoutes.changeInternshipPlanStatusPath)
  @RequirePermissions(p.internshipPlans)
  @ApiOperation({ summary: 'change Internship Plan Status' })
  changeInternshipPlanStatus(
    @Param('internshipId') internshipId: string,
    @Param('id') id: string,
    @Body() dto: OfferingStatusDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.transition(
      internshipId,
      id,
      actor,
      AuditAction.STATUS_CHANGE,
      dto.status,
    );
  }
  @Delete(catalogInternshipPlansRoutes.archiveInternshipPlanPath)
  @RequirePermissions(p.internshipPlans, p.archive)
  @ApiOperation({ summary: 'archive Internship Plan' })
  archiveInternshipPlan(
    @Param('internshipId') internshipId: string,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.transition(internshipId, id, actor, AuditAction.DELETE);
  }
  @Post(catalogInternshipPlansRoutes.restoreInternshipPlanPath)
  @RequirePermissions(p.internshipPlans, p.restore)
  @ApiOperation({ summary: 'restore Internship Plan' })
  @HttpCode(200)
  restoreInternshipPlan(
    @Param('internshipId') internshipId: string,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.plans.transition(internshipId, id, actor, AuditAction.RESTORE);
  }
}
