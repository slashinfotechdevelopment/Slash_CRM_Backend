import { catalogAssignmentsRoutes } from '../routes/catalog-assignments.routes';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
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
import {
  CatalogAssignmentAccessService,
  type AssignmentKind,
} from '../services/catalog-assignment-access.service';
import { CatalogAssignmentMutationsService } from '../services/catalog-assignment-mutations.service';
import { CatalogAssignmentQueriesService } from '../services/catalog-assignment-queries.service';
import {
  AssignmentQueryDto,
  AssignmentStatusDto,
  CreateAssignmentDto,
  EligibleEmployeeQueryDto,
  UpdateOfferingEmployeeAssignmentDto,
} from '../dto/catalog-assignments.dto';

@ApiTags('Catalog trainer and mentor assignments')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(catalogAssignmentsRoutes.prefix)
export class CatalogAssignmentsController {
  constructor(
    private readonly queries: CatalogAssignmentQueriesService,
    private readonly mutations: CatalogAssignmentMutationsService,
    private readonly assignmentAccess: CatalogAssignmentAccessService,
  ) {}

  private kind(value: string): AssignmentKind {
    if (value === 'courses' || value === 'internships') return value;
    throw new NotFoundException('Catalog offering type not found.');
  }

  @Get()
  @RequirePermissions(p.view)
  @ApiOperation({ summary: 'List current trainer and mentor assignments' })
  list(
    @Param('kind') kind: string,
    @Param('offeringId') offeringId: string,
    @Query() query: AssignmentQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.queries.list(offeringId, this.kind(kind), query, actor);
  }

  @Get(catalogAssignmentsRoutes.historyPath)
  @RequirePermissions(p.view, p.archivedView)
  @ApiOperation({ summary: 'List archived trainer and mentor assignments' })
  history(
    @Param('kind') kind: string,
    @Param('offeringId') offeringId: string,
    @Query() query: AssignmentQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.queries.list(offeringId, this.kind(kind), query, actor, true);
  }

  @Get(catalogAssignmentsRoutes.eligiblePath)
  @RequirePermissions(p.view)
  @RequireAnyPermissions(p.assignTrainers, p.assignMentors)
  @ApiOperation({ summary: 'Search eligible employees for an assignment' })
  eligible(
    @Param('kind') kind: string,
    @Param('offeringId') offeringId: string,
    @Query() query: EligibleEmployeeQueryDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.queries.eligible(offeringId, this.kind(kind), query, actor);
  }

  @Post(catalogAssignmentsRoutes.createPath)
  @RequireAnyPermissions(p.assignTrainers, p.assignMentors)
  @ApiOperation({ summary: 'Assign a trainer or mentor' })
  create(
    @Param('kind') kind: string,
    @Param('offeringId') offeringId: string,
    @Param('responsibility') value: string,
    @Body() dto: CreateAssignmentDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.mutations.create(
      offeringId,
      this.kind(kind),
      this.assignmentAccess.responsibility(value),
      dto,
      actor,
    );
  }

  @Patch(catalogAssignmentsRoutes.updatePath)
  @RequireAnyPermissions(p.assignTrainers, p.assignMentors)
  @ApiOperation({ summary: 'Update assignment details' })
  update(
    @Param('kind') kind: string,
    @Param('offeringId') offeringId: string,
    @Param('responsibility') value: string,
    @Param('assignmentId') assignmentId: string,
    @Body() dto: UpdateOfferingEmployeeAssignmentDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.mutations.update(
      offeringId,
      assignmentId,
      this.kind(kind),
      this.assignmentAccess.responsibility(value),
      dto,
      actor,
    );
  }

  @Patch(catalogAssignmentsRoutes.statusPath)
  @RequireAnyPermissions(p.assignTrainers, p.assignMentors)
  @ApiOperation({ summary: 'Activate or deactivate an assignment' })
  status(
    @Param('kind') kind: string,
    @Param('offeringId') offeringId: string,
    @Param('responsibility') value: string,
    @Param('assignmentId') assignmentId: string,
    @Body() dto: AssignmentStatusDto,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.mutations.status(
      offeringId,
      assignmentId,
      this.kind(kind),
      this.assignmentAccess.responsibility(value),
      dto.status,
      actor,
    );
  }

  @Patch(catalogAssignmentsRoutes.primaryPath)
  @RequireAnyPermissions(p.assignTrainers, p.assignMentors)
  @ApiOperation({ summary: 'Make an assignment primary' })
  primary(
    @Param('kind') kind: string,
    @Param('offeringId') offeringId: string,
    @Param('responsibility') value: string,
    @Param('assignmentId') assignmentId: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.mutations.primary(
      offeringId,
      assignmentId,
      this.kind(kind),
      this.assignmentAccess.responsibility(value),
      actor,
    );
  }

  @Delete(catalogAssignmentsRoutes.archivePath)
  @RequirePermissions(p.archive)
  @RequireAnyPermissions(p.assignTrainers, p.assignMentors)
  @ApiOperation({ summary: 'Archive an assignment' })
  archive(
    @Param('kind') kind: string,
    @Param('offeringId') offeringId: string,
    @Param('responsibility') value: string,
    @Param('assignmentId') assignmentId: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.mutations.archiveOrRestore(
      offeringId,
      assignmentId,
      this.kind(kind),
      this.assignmentAccess.responsibility(value),
      false,
      actor,
    );
  }

  @Post(catalogAssignmentsRoutes.restorePath)
  @HttpCode(200)
  @RequirePermissions(p.restore)
  @RequireAnyPermissions(p.assignTrainers, p.assignMentors)
  @ApiOperation({ summary: 'Restore an archived assignment' })
  restore(
    @Param('kind') kind: string,
    @Param('offeringId') offeringId: string,
    @Param('responsibility') value: string,
    @Param('assignmentId') assignmentId: string,
    @CurrentUser() actor: CatalogActor,
  ) {
    return this.mutations.archiveOrRestore(
      offeringId,
      assignmentId,
      this.kind(kind),
      this.assignmentAccess.responsibility(value),
      true,
      actor,
    );
  }
}
