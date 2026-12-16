import { catalogMastersRoutes } from '../routes/catalog-masters.routes';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  RequireAnyPermissions,
  RequirePermissions,
} from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import {
  catalogPermissions as p,
  type CatalogActor,
} from '../services/catalog-access.service';
import { CatalogMastersService } from '../services/catalog-masters.service';
import {
  CatalogMaster,
  CatalogMasterQueryDto,
  CatalogStatusDto,
  CreateCatalogMasterDto,
  UpdateCatalogMasterDto,
} from '../dto/catalog.dto';

const manage = () => RequireAnyPermissions(p.categories, p.technologies);
const masterParam = () => Param('master', new ParseEnumPipe(CatalogMaster));

@ApiTags('Catalog masters')
@ApiBearerAuth('JWT-auth')
@ApiParam({ name: 'master', enum: CatalogMaster })
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(catalogMastersRoutes.prefix)
export class CatalogMastersController {
  constructor(private readonly masters: CatalogMastersService) {}

  @Get()
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'List service or technology categories' })
  list(
    @masterParam() master: CatalogMaster,
    @Query() query: CatalogMasterQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.list(master, query, actor, false);
  }

  @Get(catalogMastersRoutes.archivedPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'List archived service or technology categories' })
  archived(
    @masterParam() master: CatalogMaster,
    @Query() query: CatalogMasterQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.list(master, query, actor, true);
  }

  @Get(catalogMastersRoutes.archivedDetailPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'Get an archived catalog category' })
  archivedDetail(
    @masterParam() master: CatalogMaster,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.detail(master, id, actor, true);
  }

  @Get(catalogMastersRoutes.detailPath)
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'Get a catalog category' })
  detail(
    @masterParam() master: CatalogMaster,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.detail(master, id, actor, false);
  }

  @Post()
  @manage()
  @ApiOperation({ summary: 'Create a catalog category' })
  create(
    @masterParam() master: CatalogMaster,
    @Body() dto: CreateCatalogMasterDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.create(master, dto, actor);
  }

  @Patch(catalogMastersRoutes.updatePath)
  @manage()
  @ApiOperation({ summary: 'Update a catalog category' })
  update(
    @masterParam() master: CatalogMaster,
    @Param('id') id: string,
    @Body() dto: UpdateCatalogMasterDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.update(master, id, dto, actor);
  }

  @Patch(catalogMastersRoutes.statusPath)
  @manage()
  @ApiOperation({ summary: 'Change a catalog category status' })
  status(
    @masterParam() master: CatalogMaster,
    @Param('id') id: string,
    @Body() dto: CatalogStatusDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.status(master, id, dto.status, actor);
  }

  @Delete(catalogMastersRoutes.archivePath)
  @manage()
  @RequirePermissions(p.archive)
  @ApiOperation({ summary: 'Archive a catalog category' })
  archive(
    @masterParam() master: CatalogMaster,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.archive(master, id, actor);
  }

  @Post(catalogMastersRoutes.restorePath)
  @HttpCode(200)
  @manage()
  @RequirePermissions(p.restore)
  @ApiOperation({ summary: 'Restore a catalog category' })
  restore(
    @masterParam() master: CatalogMaster,
    @Param('id') id: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.masters.restore(master, id, actor);
  }
}
