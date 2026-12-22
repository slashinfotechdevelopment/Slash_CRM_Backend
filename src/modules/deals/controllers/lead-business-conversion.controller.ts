import { leadBusinessConversionRoutes } from '../routes/lead-business-conversion.routes';
import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { CatalogActor } from '../../catalog/services/catalog-access.service';
import { DealConversionService } from '../services/deal-conversion.service';
import { BusinessConvertLeadDto, DealClientSuggestionsDto, LeadConversionDealsDto, ReconcileLeadDto } from '../dto/deal.dto';
import { dealPermissions as p } from '../constants/deal-permissions.constants';

@ApiTags('Lead business conversion')
@ApiBearerAuth()
@Controller(leadBusinessConversionRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LeadBusinessConversionController {
  constructor(private readonly conversion: DealConversionService) {}

  @Post(leadBusinessConversionRoutes.convertPath) @HttpCode(200) @RequirePermissions(leadBusinessConversionRoutes.convertPermission, p.convert)
  convert(@CurrentUser() actor: CatalogActor, @Param('id') id: string, @Body() dto: BusinessConvertLeadDto) {
    return this.conversion.convert(actor, id, dto);
  }

  @Post(leadBusinessConversionRoutes.reconcilePath) @HttpCode(200) @RequirePermissions(leadBusinessConversionRoutes.reconcilePermission, p.reconcile)
  reconcile(@CurrentUser() actor: CatalogActor, @Param('id') id: string, @Body() dto: ReconcileLeadDto) {
    return this.conversion.reconcile(actor, id, dto);
  }

  @Get(leadBusinessConversionRoutes.dealsPath)
  @RequirePermissions(leadBusinessConversionRoutes.convertPermission, p.convert)
  eligibleDeals(@CurrentUser() actor: CatalogActor, @Param('id') id: string, @Query() query: LeadConversionDealsDto) {
    return this.conversion.eligibleDeals(actor, id, query);
  }

  @Get(leadBusinessConversionRoutes.clientsPath)
  clients(@CurrentUser() actor: CatalogActor, @Param('id') id: string, @Query() query: DealClientSuggestionsDto) {
    return this.conversion.suggestions(actor, id, query);
  }
}
