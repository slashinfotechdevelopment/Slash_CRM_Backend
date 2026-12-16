import { trainingOperationsRoutes } from '../routes/training-operations.routes';
import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { TrainingAttendanceService } from '../services/training-attendance.service';
import { TrainingLearningService } from '../services/training-learning.service';
import { TrainingProgressService } from '../services/training-progress.service';
import { TrainingStipendsService } from '../services/training-stipends.service';

@ApiTags('Course and Internship Execution')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller(trainingOperationsRoutes.prefix)
export class TrainingOperationsController {
  constructor(private readonly marks: TrainingAttendanceService,
    private readonly learning: TrainingLearningService,
    private readonly progress: TrainingProgressService,
    private readonly stipends: TrainingStipendsService) {}

  @Get(trainingOperationsRoutes.attendancePath)
  attendance(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Query() body: unknown) {
    return this.marks.read(actor, idText(batchId), body);
  }

  @Post(trainingOperationsRoutes.markPath)
  mark(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: unknown) {
    return this.marks.mark(actor, idText(batchId), body);
  }

  @Get(trainingOperationsRoutes.learningDetailPath)
  learningDetail(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Query('placementId') id?: string) {
    return this.learning.read(actor, idText(batchId), id ? idText(id) : undefined);
  }

  @Post(trainingOperationsRoutes.topicPath)
  topic(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.learning.topic(actor, idText(batchId), idText(id), body);
  }

  @Post(trainingOperationsRoutes.activityPath)
  activity(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: unknown) {
    return this.learning.activity(actor, idText(batchId), body);
  }

  @Post(trainingOperationsRoutes.submissionPath)
  submission(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Param('placement') placement: string, @Body() body: unknown) {
    return this.learning.submission(actor, idText(batchId), idText(id), idText(placement), body);
  }

  @Post(trainingOperationsRoutes.assessmentPath)
  assessment(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Body() body: unknown) {
    return this.learning.assessment(actor, idText(batchId), body);
  }

  @Post(trainingOperationsRoutes.evaluationPath)
  evaluation(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Param('placement') placement: string, @Body() body: unknown) {
    return this.learning.evaluation(actor, idText(batchId), idText(id), idText(placement), body);
  }

  @Get(trainingOperationsRoutes.progressSummaryPath)
  progressSummary(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Query() body: unknown) {
    return this.progress.summary(actor, idText(batchId), body);
  }

  @Post(trainingOperationsRoutes.finishPath)
  finish(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.progress.finish(actor, idText(batchId), idText(id), body);
  }

  @Get(trainingOperationsRoutes.stipendDetailsPath)
  stipendDetails(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string) {
    return this.stipends.read(actor, idText(batchId), idText(id));
  }

  @Post(trainingOperationsRoutes.policyPath)
  policy(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.stipends.policy(actor, idText(batchId), idText(id), body);
  }

  @Post(trainingOperationsRoutes.calculatePath)
  calculate(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.stipends.calculate(actor, idText(batchId), idText(id), body);
  }

  @Post(trainingOperationsRoutes.decisionPath)
  decision(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('id') id: string, @Param('stipendId') stipendId: string, @Body() body: unknown) {
    return this.stipends.action(actor, idText(batchId), idText(id), idText(stipendId), body);
  }
}
