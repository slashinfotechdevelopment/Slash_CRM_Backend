import { trainingBatchesRoutes } from '../routes/training-batches.routes';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { TrainingBatchQueryDto, TrainingEnrollmentDto } from '../dto/training.dto';
import { TrainingBatchesService } from '../services/training-batches.service';
import { TrainingEnrollmentsService } from '../services/training-enrollments.service';
import { TrainingQueriesService } from '../services/training-queries.service';
import { TrainingScheduleService } from '../services/training-schedule.service';

@ApiTags('Course and Internship Execution')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller(trainingBatchesRoutes.prefix)
export class TrainingBatchesController {
  constructor(private readonly batches: TrainingBatchesService,
    private readonly enroll: TrainingEnrollmentsService,
    private readonly queries: TrainingQueriesService,
    private readonly schedule: TrainingScheduleService) {}

  @Get()
  list(@CurrentUser() actor: Actor, @Query() body: TrainingBatchQueryDto) {
    return this.batches.list(actor, body);
  }

  @Post()
  create(@CurrentUser() actor: Actor, @Body() body: unknown) {
    return this.batches.save(actor, body);
  }

  @Get(trainingBatchesRoutes.detailPath)
  detail(@CurrentUser() actor: Actor, @Param('batchId') batchId: string) {
    return this.batches.detail(actor, idText(batchId));
  }

  @Patch(trainingBatchesRoutes.updatePath)
  update(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: unknown) {
    return this.batches.save(actor, body, idText(batchId));
  }

  @Post(trainingBatchesRoutes.lifecyclePath)
  lifecycle(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: unknown) {
    return this.batches.transition(actor, idText(batchId), body);
  }

  @Post(trainingBatchesRoutes.trainersPath)
  trainers(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: unknown) {
    return this.batches.staff(actor, idText(batchId), body);
  }

  @Get(trainingBatchesRoutes.historyPath)
  history(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Query() body: unknown) {
    return this.queries.history(actor, idText(batchId), body);
  }

  @Get(trainingBatchesRoutes.enrollmentsPath)
  enrollments(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Query() body: unknown) {
    return this.enroll.list(actor, idText(batchId), body);
  }

  @Post(trainingBatchesRoutes.createEnrollmentPath)
  createEnrollment(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: TrainingEnrollmentDto) {
    return this.enroll.create(actor, idText(batchId), body);
  }

  @Post(trainingBatchesRoutes.participantPath)
  participant(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: unknown) {
    return this.enroll.saveProfile(actor, idText(batchId), body);
  }

  @Patch(trainingBatchesRoutes.editProfilePath)
  editProfile(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: unknown, @Param('id') id: string) {
    return this.enroll.saveProfile(actor, idText(batchId), body, idText(id));
  }

  @Get(trainingBatchesRoutes.commercialPath)
  commercial(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string) {
    return this.enroll.provenance(actor, idText(batchId), idText(id));
  }

  @Post(trainingBatchesRoutes.changePath)
  change(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.enroll.change(actor, idText(batchId), idText(id), body);
  }

  @Get(trainingBatchesRoutes.sessionsPath)
  sessions(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Query() body: unknown) {
    return this.schedule.list(actor, idText(batchId), body);
  }

  @Post(trainingBatchesRoutes.sessionPath)
  session(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: unknown) {
    return this.schedule.session(actor, idText(batchId), body);
  }

  @Patch(trainingBatchesRoutes.editSessionPath)
  editSession(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.schedule.session(actor, idText(batchId), body, idText(id));
  }

  @Post(trainingBatchesRoutes.sessionStatusPath)
  sessionStatus(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.schedule.status(actor, idText(batchId), idText(id), body);
  }

  @Post(trainingBatchesRoutes.rulePath)
  rule(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: unknown) {
    return this.schedule.rule(actor, idText(batchId), body);
  }

  @Post(trainingBatchesRoutes.ruleActionPath)
  ruleAction(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.schedule.ruleAction(actor, idText(batchId), idText(id), body);
  }
}
