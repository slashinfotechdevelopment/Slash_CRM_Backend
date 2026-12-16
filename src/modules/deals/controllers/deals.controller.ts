import { dealsRoutes } from '../routes/deals.routes';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { CatalogActor } from '../../catalog/services/catalog-access.service';
import {
  AssignDealDto, CancelDealDto, CreateDealDto, DealDepartmentDto, DealEmployeeQueryDto,
  DealDraftDto, DealHistoryDto, DealListDto, DealPricingDto, UpdateDealDto,
} from '../dto/deal.dto';
import { DealReadsService } from '../services/deal-reads.service';
import { DealService } from '../services/deal.service';
import { dealPermissions as p } from '../constants/deal-permissions.constants';

@ApiTags('Deals')
@ApiBearerAuth()
@Controller(dealsRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class DealsController {
  constructor(private readonly reads: DealReadsService, private readonly deals: DealService) {}

  @Get() @RequirePermissions(p.view)
  list(@CurrentUser() actor: CatalogActor, @Query() query: DealListDto) { return this.reads.list(actor, query, false); }

  @Get(dealsRoutes.archivedPath) @RequirePermissions(p.view, p.archived)
  archived(@CurrentUser() actor: CatalogActor, @Query() query: DealListDto) { return this.reads.list(actor, query, true); }

  @Get(dealsRoutes.departmentsPath)
  departments(@CurrentUser() actor: CatalogActor, @Query() query: DealDepartmentDto) {
    return this.reads.departments(actor, query, query.assigning === 'true');
  }

  @Get(dealsRoutes.employeesPath) @RequirePermissions(p.assign)
  employees(@CurrentUser() actor: CatalogActor, @Query() query: DealEmployeeQueryDto) {
    return this.reads.employees(actor, query);
  }

  @Post() @RequirePermissions(p.create)
  create(@CurrentUser() actor: CatalogActor, @Body() dto: CreateDealDto) { return this.deals.create(actor, dto); }

  @Post(dealsRoutes.previewPath) @HttpCode(200) @RequirePermissions(p.create)
  preview(@CurrentUser() actor: CatalogActor, @Body() dto: DealDraftDto) { return this.deals.preview(actor, dto); }

  @Get(dealsRoutes.detailPath) @RequirePermissions(p.view)
  detail(@CurrentUser() actor: CatalogActor, @Param('id') id: string, @Query('archived') archived?: string) {
    return this.reads.detail(actor, id, archived === 'true');
  }

  @Patch(dealsRoutes.updatePath) @RequirePermissions(p.update)
  update(@CurrentUser() actor: CatalogActor, @Param('id') id: string, @Body() dto: UpdateDealDto) { return this.deals.update(actor, id, dto); }

  @Patch(dealsRoutes.assignPath) @RequirePermissions(p.assign)
  assign(@CurrentUser() actor: CatalogActor, @Param('id') id: string, @Body() dto: AssignDealDto) { return this.deals.assign(actor, id, dto); }

  @Patch(dealsRoutes.pricePath) @RequirePermissions(p.pricing)
  price(@CurrentUser() actor: CatalogActor, @Param('id') id: string, @Body() dto: DealPricingDto) { return this.deals.reprice(actor, id, dto); }

  @Post(dealsRoutes.confirmPath) @HttpCode(200) @RequirePermissions(p.approve)
  confirm(@CurrentUser() actor: CatalogActor, @Param('id') id: string) { return this.deals.transition(actor, id, 'CONFIRMED'); }

  @Post(dealsRoutes.completePath) @HttpCode(200) @RequirePermissions(p.status)
  complete(@CurrentUser() actor: CatalogActor, @Param('id') id: string) { return this.deals.transition(actor, id, 'COMPLETED'); }

  @Post(dealsRoutes.cancelPath) @HttpCode(200) @RequirePermissions(p.status)
  cancel(@CurrentUser() actor: CatalogActor, @Param('id') id: string, @Body() dto: CancelDealDto) {
    return this.deals.transition(actor, id, 'CANCELLED', dto.reason);
  }

  @Delete(dealsRoutes.archivePath) @RequirePermissions(p.archive)
  archive(@CurrentUser() actor: CatalogActor, @Param('id') id: string) { return this.deals.archive(actor, id, false); }

  @Post(dealsRoutes.restorePath) @HttpCode(200) @RequirePermissions(p.restore, p.archived)
  restore(@CurrentUser() actor: CatalogActor, @Param('id') id: string) { return this.deals.archive(actor, id, true); }

  @Get(dealsRoutes.activityPath) @RequirePermissions(p.view)
  activity(@CurrentUser() actor: CatalogActor, @Param('id') id: string,
    @Query() query: DealHistoryDto) {
    return this.reads.history(actor, id, query, query.archived === 'true', false);
  }

  @Get(dealsRoutes.auditPath) @RequirePermissions(p.view)
  audit(@CurrentUser() actor: CatalogActor, @Param('id') id: string,
    @Query() query: DealHistoryDto) {
    return this.reads.history(actor, id, query, query.archived === 'true', true);
  }
}
