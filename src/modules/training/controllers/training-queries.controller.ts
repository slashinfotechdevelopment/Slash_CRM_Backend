import { trainingQueriesRoutes } from '../routes/training-queries.routes';
import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { TrainingEnrollmentsService } from '../services/training-enrollments.service';
import { TrainingQueriesService } from '../services/training-queries.service';

@Controller(trainingQueriesRoutes.prefix)
@UseGuards(JwtAuthGuard)
export class TrainingQueriesController {
  constructor(private readonly queries: TrainingQueriesService, private readonly enrollments: TrainingEnrollmentsService) {}
  @Get(trainingQueriesRoutes.lookupsPath)
  lookups(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.queries.lookups(actor, query); }

  @Get(trainingQueriesRoutes.profilesPath)
  profiles(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.enrollments.profiles(actor, query); }

  @Get(trainingQueriesRoutes.profilePath)
  profile(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.enrollments.history(actor, idText(id)); }

  @Get(trainingQueriesRoutes.relatedPath)
  related(@CurrentUser() actor: Actor, @Param('entity') entity: string, @Param('id') id: string) {
    return this.queries.related(actor, entity, idText(id));
  }
}
