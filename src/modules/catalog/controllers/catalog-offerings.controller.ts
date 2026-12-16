import { catalogOfferingsRoutes } from '../routes/catalog-offerings.routes';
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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import {
  catalogPermissions as p,
  type CatalogActor,
} from '../services/catalog-access.service';
import { CatalogOfferingsService } from '../services/catalog-offerings.service';
import {
  CreateDevelopmentOfferingDto,
  OfferingQueryDto,
  OfferingStatusDto,
  OfferingTechnologiesDto,
  UpdateDevelopmentOfferingDto,
} from '../dto/catalog.dto';

@ApiTags('Catalog offerings')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(catalogOfferingsRoutes.prefix)
export class CatalogOfferingsController {
  constructor(private readonly offerings: CatalogOfferingsService) {}

  @Get()
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'List development offerings' })
  list(@Query() query: OfferingQueryDto, @CurrentUser() actor: CatalogActor) {
    return this.offerings.list(query, actor, false);
  }

  @Get(catalogOfferingsRoutes.archivedPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'List archived development offerings' })
  archived(
    @Query() query: OfferingQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.offerings.list(query, actor, true);
  }

  @Get(catalogOfferingsRoutes.archivedDetailPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'Get an archived development offering' })
  archivedDetail(@Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.offerings.detail(id, actor, true);
  }

  @Get(catalogOfferingsRoutes.detailPath)
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'Get a development offering' })
  detail(@Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.offerings.detail(id, actor, false);
  }

  @Post()
  @RequirePermissions(p.development)
  @ApiOperation({ summary: 'Create a draft development offering' })
  create(
    @Body() dto: CreateDevelopmentOfferingDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.offerings.create(dto, actor);
  }

  @Patch(catalogOfferingsRoutes.updatePath)
  @RequirePermissions(p.development)
  @ApiOperation({ summary: 'Update a development offering' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateDevelopmentOfferingDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.offerings.update(id, dto, actor);
  }

  @Patch(catalogOfferingsRoutes.statusPath)
  @RequirePermissions(p.development)
  @ApiOperation({ summary: 'Change a development offering status' })
  status(
    @Param('id') id: string,
    @Body() dto: OfferingStatusDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.offerings.status(id, dto.status, actor);
  }

  @Put(catalogOfferingsRoutes.mapTechnologiesPath)
  @RequirePermissions(p.development)
  @ApiOperation({
    summary: 'Replace a development offering’s current technology mapping',
  })
  mapTechnologies(
    @Param('id') id: string,
    @Body() dto: OfferingTechnologiesDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.offerings.mapTechnologies(id, dto.technologyIds, actor);
  }

  @Delete(catalogOfferingsRoutes.archivePath)
  @RequirePermissions(p.development, p.archive)
  @ApiOperation({ summary: 'Archive a development offering' })
  archive(@Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.offerings.archive(id, actor);
  }

  @Post(catalogOfferingsRoutes.restorePath)
  @HttpCode(200)
  @RequirePermissions(p.development, p.restore)
  @ApiOperation({ summary: 'Restore a development offering' })
  restore(@Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.offerings.restore(id, actor);
  }
}
