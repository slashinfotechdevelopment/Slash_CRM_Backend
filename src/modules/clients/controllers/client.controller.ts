import { clientRoutes } from '../routes/client.routes';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseBoolPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CatalogPageDto, CatalogStatusDto } from '../../catalog/dto/catalog.dto';
import type { ClientActor } from '../services/client-access.service';
import { ClientHistoryQuery, ClientPageDto, CreateClientDto, DepartmentDto, DepartmentQuery, ManualActivityDto, UpdateClientDto } from '../dto/client.dto';
import { ClientRelationshipsService } from '../services/client-relationships.service';
import { ClientService } from '../services/client.service';

@ApiTags('Clients')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller(clientRoutes.prefix)
export class ClientController {
  constructor(private readonly clients: ClientService, private readonly relationships: ClientRelationshipsService) {}

  @Get()
  list(@CurrentUser() actor: ClientActor, @Query() query: ClientPageDto) {
    return this.clients.list(actor, query, 'current');
  }

  @Get(clientRoutes.archivedPath)
  archived(@CurrentUser() actor: ClientActor, @Query() query: ClientPageDto) {
    return this.clients.list(actor, query, 'archived');
  }

  @Get(clientRoutes.lookupPath)
  lookup(@CurrentUser() actor: ClientActor, @Query() query: ClientPageDto) {
    return this.clients.list(actor, query, 'lookup');
  }

  @Get(clientRoutes.departmentsPath)
  departments(@CurrentUser() actor: ClientActor, @Query() query: DepartmentQuery) {
    return this.clients.departments(actor, query, Boolean(query.moving));
  }

  @Get(clientRoutes.detailPath)
  detail(@CurrentUser() actor: ClientActor, @Param('id') id: string,
    @Query('archived', new ParseBoolPipe({ optional: true })) archived?: boolean) {
    return this.clients.detail(actor, id, Boolean(archived));
  }

  @Post()
  create(@CurrentUser() actor: ClientActor, @Body() dto: CreateClientDto) {
    return this.clients.save(actor, dto);
  }

  @Patch(clientRoutes.updatePath)
  update(@CurrentUser() actor: ClientActor, @Param('id') id: string, @Body() dto: UpdateClientDto) {
    return this.clients.save(actor, dto, id);
  }

  @Patch(clientRoutes.statusPath)
  status(@CurrentUser() actor: ClientActor, @Param('id') id: string, @Body() dto: CatalogStatusDto) {
    return this.clients.lifecycle(actor, id, 'STATUS_CHANGE', dto.status);
  }

  @Delete(clientRoutes.archivePath)
  archive(@CurrentUser() actor: ClientActor, @Param('id') id: string) {
    return this.clients.lifecycle(actor, id, 'DELETE');
  }

  @Post(clientRoutes.restorePath)
  @HttpCode(200)
  restore(@CurrentUser() actor: ClientActor, @Param('id') id: string) {
    return this.clients.lifecycle(actor, id, 'RESTORE');
  }

  @Patch(clientRoutes.movePath)
  move(@CurrentUser() actor: ClientActor, @Param('id') id: string, @Body() dto: DepartmentDto) {
    return this.clients.move(actor, id, dto.departmentId);
  }

  @Get(clientRoutes.activitiesPath)
  activities(@CurrentUser() actor: ClientActor, @Param('id') id: string, @Query() query: ClientHistoryQuery) {
    return this.clients.activities(actor, id, query, Boolean(query.archived));
  }

  @Post(clientRoutes.addActivityPath)
  addActivity(@CurrentUser() actor: ClientActor, @Param('id') id: string, @Body() dto: ManualActivityDto) {
    return this.clients.addActivity(actor, id, dto);
  }

  @Get(clientRoutes.employeesPath)
  employees(@CurrentUser() actor: ClientActor, @Param('id') id: string, @Query() query: CatalogPageDto) {
    return this.relationships.lookup(actor, id, query);
  }

}
