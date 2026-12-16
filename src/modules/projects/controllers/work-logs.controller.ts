import { workLogsRoutes } from '../routes/work-logs.routes';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { ProjectCostingService } from '../services/project-costing.service';
import { WorkLogsService } from '../services/work-logs.service';
import { WorkTimersService } from '../services/work-timers.service';

@ApiTags('Work Logs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller(workLogsRoutes.prefix)
export class WorkLogsController {
  constructor(private readonly logs: WorkLogsService, private readonly timers: WorkTimersService, private readonly costing: ProjectCostingService) {}

  @Get()
  list(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.logs.list(actor, query); }

  @Get(workLogsRoutes.pendingPath)
  pending(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.logs.list(actor, query, true); }

  @Get(workLogsRoutes.activePath)
  active(@CurrentUser() actor: Actor) { return this.timers.active(actor); }

  @Post(workLogsRoutes.startPath)
  start(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.timers.start(actor, input); }

  @Post(workLogsRoutes.ratePath)
  rate(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.costing.rate(actor, input); }

  @Get(workLogsRoutes.ratesPath)
  rates(@CurrentUser() actor: Actor, @Param('employee') employee: string, @Query('departmentId') department: string) {
    return this.costing.rates(actor, idText(employee), idText(department));
  }

  @Post()
  create(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.logs.create(actor, input); }

  @Patch(workLogsRoutes.editPath)
  edit(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.logs.edit(actor, idText(id), input);
  }

  @Post(workLogsRoutes.submitPath)
  submit(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.logs.submit(actor, idText(id), input);
  }

  @Post(workLogsRoutes.reviewPath)
  review(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.logs.review(actor, idText(id), input);
  }

  @Post(workLogsRoutes.correctPath)
  correct(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.logs.correction(actor, idText(id), input);
  }

  @Post(workLogsRoutes.reconcilePath)
  reconcile(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.timers.reconcile(actor, idText(id), input);
  }

  @Post(workLogsRoutes.timerPath)
  timer(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) {
    return this.timers.change(actor, idText(id), input);
  }
}
