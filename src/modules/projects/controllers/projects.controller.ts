import { projectsRoutes } from '../routes/projects.routes';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { ProjectCostingService } from '../services/project-costing.service';
import { ProjectDeliverablesService } from '../services/project-deliverables.service';
import { ProjectLifecycleService } from '../services/project-lifecycle.service';
import { ProjectLookupsService } from '../services/project-lookups.service';
import { developmentMilestones, ProjectMilestonesService } from '../services/project-milestones.service';
import { ProjectOverviewService } from '../services/project-overview.service';
import { ProjectTeamService } from '../services/project-team.service';
import { ProjectsService } from '../services/projects.service';

@ApiTags('Projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller(projectsRoutes.prefix)
export class ProjectsController {
  constructor(private readonly projects: ProjectsService, private readonly lifecycle: ProjectLifecycleService,
    private readonly team: ProjectTeamService, private readonly milestones: ProjectMilestonesService,
    private readonly deliverables: ProjectDeliverablesService, private readonly costing: ProjectCostingService,
    private readonly lookups: ProjectLookupsService, private readonly overview: ProjectOverviewService) {}

  @Get()
  list(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.projects.list(actor, query); }

  @Post()
  create(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.projects.create(actor, input); }

  @Get(projectsRoutes.summaryPath)
  summary(@CurrentUser() actor: Actor) { return this.overview.read(actor); }

  @Get(projectsRoutes.presetsPath)
  presets() { return developmentMilestones; }

  @Get(projectsRoutes.lookupPath)
  lookup(@CurrentUser() actor: Actor, @Query('kind') kind: string, @Query('search') search?: string,
    @Query('departmentId') departmentId?: string, @Query('selected') selected?: string) {
    return this.lookups.find(actor, kind, search, departmentId, selected);
  }

  @Get(projectsRoutes.historyPath)
  history(@CurrentUser() actor: Actor, @Param('id') id: string, @Query('page') page?: string) {
    return this.lookups.history(actor, idText(id), page);
  }

  @Get(projectsRoutes.detailPath)
  detail(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.projects.detail(actor, idText(id)); }

  @Patch(projectsRoutes.updatePath)
  update(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.projects.update(actor, idText(id), input);
  }

  @Get(projectsRoutes.commercialPath)
  commercial(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.projects.commercialView(actor, idText(id)); }

  @Get(projectsRoutes.costsPath)
  costs(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.costing.detail(actor, idText(id)); }

  @Patch(projectsRoutes.estimatePath)
  estimate(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.costing.setEstimate(actor, idText(id), input);
  }

  @Post(projectsRoutes.expensePath)
  expense(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.costing.expense(actor, idText(id), input);
  }

  @Post(projectsRoutes.transitionPath)
  transition(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.lifecycle.transition(actor, idText(id), input);
  }

  @Post(projectsRoutes.progressPath)
  progress(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.projects.setProgress(actor, idText(id), input);
  }

  @Post(projectsRoutes.addMemberPath)
  addMember(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.team.add(actor, idText(id), input);
  }

  @Post(projectsRoutes.endMemberPath)
  endMember(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('member') member: string, @Body() input: unknown) {
    return this.team.end(actor, idText(id), idText(member), input);
  }

  @Post(projectsRoutes.addMilestonePath)
  addMilestone(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.milestones.save(actor, idText(id), input);
  }

  @Patch(projectsRoutes.editMilestonePath)
  editMilestone(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('milestone') milestone: string, @Body() input: unknown) {
    return this.milestones.save(actor, idText(id), input, idText(milestone));
  }

  @Post(projectsRoutes.importPresetsPath)
  importPresets(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.milestones.presets(actor, idText(id), input);
  }

  @Post(projectsRoutes.dependencyPath)
  dependency(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.milestones.dependency(actor, idText(id), input);
  }

  @Post(projectsRoutes.milestoneDependencyPath)
  milestoneDependency(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('milestone') milestone: string, @Body() input: unknown) {
    return this.milestones.dependency(actor, idText(id), input, idText(milestone));
  }

  @Post(projectsRoutes.addDeliverablePath)
  addDeliverable(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.deliverables.save(actor, idText(id), input);
  }

  @Patch(projectsRoutes.editDeliverablePath)
  editDeliverable(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('deliverable') deliverable: string, @Body() input: unknown) {
    return this.deliverables.save(actor, idText(id), input, idText(deliverable));
  }

  @Post(projectsRoutes.submitPath)
  submit(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('deliverable') deliverable: string, @Body() input: unknown) {
    return this.deliverables.submit(actor, idText(id), idText(deliverable), input);
  }

  @Post(projectsRoutes.reviewPath)
  review(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('deliverable') deliverable: string, @Body() input: unknown) {
    return this.deliverables.review(actor, idText(id), idText(deliverable), input);
  }
}
