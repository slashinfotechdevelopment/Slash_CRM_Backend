import { leadsCatalogRoutes } from '../routes/leads-catalog.routes';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { catalogPermissions, type CatalogActor } from '../../catalog/services/catalog-access.service';
import { LeadCatalogQueryDto } from '../dto/lead-catalog-query.dto';
import { LeadCatalogService } from '../services/lead-catalog.service';

@Controller(leadsCatalogRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions(catalogPermissions.select)
export class LeadsCatalogController {
  constructor(private readonly catalog: LeadCatalogService) {}

  @Get(leadsCatalogRoutes.categoriesPath)
  categories(@Query() query: LeadCatalogQueryDto, @CurrentUser() actor: CatalogActor) {
    return this.catalog.categories(query, actor);
  }

  @Get(leadsCatalogRoutes.offeringsPath)
  offerings(@Query() query: LeadCatalogQueryDto, @CurrentUser() actor: CatalogActor) {
    return this.catalog.offerings(query, actor);
  }
}
