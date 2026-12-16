import { clientChildrenRoutes } from '../routes/client-children.routes';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseEnumPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CatalogStatusDto } from '../../catalog/dto/catalog.dto';
import type { ClientActor } from '../services/client-access.service';
import { ClientChildrenService, type ChildKind } from '../services/client-children.service';
import { AddressDto, AssignmentDto, ClientHistoryQuery, ContactDto, UpdateAddressDto, UpdateAssignmentDto, UpdateContactDto } from '../dto/client.dto';

const kinds = { contacts: 'contacts', addresses: 'addresses', assignments: 'assignments' };
const childKind = new ParseEnumPipe(kinds, { errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('Client records')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller(clientChildrenRoutes.prefix)
export class ClientChildrenController {
  constructor(private readonly children: ClientChildrenService) {}

  @Post(clientChildrenRoutes.createContactPath)
  createContact(@CurrentUser() actor: ClientActor, @Param('id') id: string, @Body() dto: ContactDto) {
    return this.children.change(actor, id, 'contacts', dto);
  }

  @Patch(clientChildrenRoutes.updateContactPath)
  updateContact(@CurrentUser() actor: ClientActor, @Param('id') id: string,
    @Param('childId') childId: string, @Body() dto: UpdateContactDto) {
    return this.children.change(actor, id, 'contacts', dto, childId);
  }

  @Post(clientChildrenRoutes.createAddressPath)
  createAddress(@CurrentUser() actor: ClientActor, @Param('id') id: string, @Body() dto: AddressDto) {
    return this.children.change(actor, id, 'addresses', dto);
  }

  @Patch(clientChildrenRoutes.updateAddressPath)
  updateAddress(@CurrentUser() actor: ClientActor, @Param('id') id: string,
    @Param('childId') childId: string, @Body() dto: UpdateAddressDto) {
    return this.children.change(actor, id, 'addresses', dto, childId);
  }

  @Post(clientChildrenRoutes.createAssignmentPath)
  createAssignment(@CurrentUser() actor: ClientActor, @Param('id') id: string, @Body() dto: AssignmentDto) {
    return this.children.change(actor, id, 'assignments', dto);
  }

  @Patch(clientChildrenRoutes.updateAssignmentPath)
  updateAssignment(@CurrentUser() actor: ClientActor, @Param('id') id: string,
    @Param('childId') childId: string, @Body() dto: UpdateAssignmentDto) {
    return this.children.change(actor, id, 'assignments', dto, childId);
  }

  @Get(clientChildrenRoutes.listPath)
  list(@CurrentUser() actor: ClientActor, @Param('id') id: string,
    @Param('kind', childKind) kind: ChildKind, @Query() query: ClientHistoryQuery) {
    return this.children.list(actor, id, kind, query, Boolean(query.archived), Boolean(query.archivedClient));
  }

  @Delete(clientChildrenRoutes.archivePath)
  archive(@CurrentUser() actor: ClientActor, @Param('id') id: string,
    @Param('kind', childKind) kind: ChildKind, @Param('childId') childId: string) {
    return this.children.lifecycle(actor, id, kind, childId, 'DELETE');
  }

  @Post(clientChildrenRoutes.restorePath)
  @HttpCode(200)
  restore(@CurrentUser() actor: ClientActor, @Param('id') id: string,
    @Param('kind', childKind) kind: ChildKind, @Param('childId') childId: string) {
    return this.children.lifecycle(actor, id, kind, childId, 'RESTORE');
  }

  @Patch(clientChildrenRoutes.statusPath)
  status(@CurrentUser() actor: ClientActor, @Param('id') id: string,
    @Param('kind', childKind) kind: ChildKind, @Param('childId') childId: string,
    @Body() dto: CatalogStatusDto) {
    return this.children.lifecycle(actor, id, kind, childId, 'STATUS_CHANGE', dto.status);
  }
}
