import { ProjectDocumentsService } from './services/project-documents.service';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CommercialDocumentsModule } from '../commercial-documents/commercial-documents.module';
import { ClientModule } from '../clients/client.module';
import { DealsModule } from '../deals/deals.module';
import { QuotationModule } from '../quotations/quotation.module';
import { SettingsModule } from '../settings/settings.module';
import { TrainingAccessModule } from '../training/training-access.module';
import { TasksModule } from '../tasks/tasks.module';
import { ProjectCommercialService } from './services/project-commercial.service';
import { ProjectAccessModule } from './project-access.module';
import { ProjectCostingService } from './services/project-costing.service';
import { ProjectDeliverablesService } from './services/project-deliverables.service';
import { ProjectDocumentsController } from './controllers/project-documents.controller';
import { ProjectLifecycleService } from './services/project-lifecycle.service';
import { ProjectLookupsService } from './services/project-lookups.service';
import { ProjectMilestonesService } from './services/project-milestones.service';
import { ProjectOverviewService } from './services/project-overview.service';
import { ProjectTeamService } from './services/project-team.service';
import { ProjectsController } from './controllers/projects.controller';
import { ProjectsService } from './services/projects.service';
import { WorkContextService } from './services/work-context.service';
import { WorkLogsController } from './controllers/work-logs.controller';
import { WorkLogsService } from './services/work-logs.service';
import { WorkTimersService } from './services/work-timers.service';

@Module({
  imports: [AuthModule, ProjectAccessModule, ClientModule, DealsModule, QuotationModule, SettingsModule, CommercialDocumentsModule, TasksModule, TrainingAccessModule],
  controllers: [ProjectsController, WorkLogsController, ProjectDocumentsController],
  exports: [WorkContextService, ProjectCostingService, ProjectsService],
  providers: [ProjectDocumentsService, ProjectOverviewService, ProjectLookupsService, ProjectsService, ProjectCommercialService, ProjectLifecycleService, ProjectTeamService, ProjectMilestonesService,
    ProjectDeliverablesService, ProjectCostingService, WorkContextService, WorkLogsService, WorkTimersService],
})
export class ProjectsModule {}
