import { Module } from '@nestjs/common';
import { TrainingAccessModule } from '../training/training-access.module';
import { ClientModule } from '../clients/client.module';
import { ProjectAccessService } from './services/project-access.service';
import { TaskExecutionService } from './services/task-execution.service';

@Module({ imports: [ClientModule, TrainingAccessModule], providers: [ProjectAccessService, TaskExecutionService], exports: [ProjectAccessService, TaskExecutionService, TrainingAccessModule] })
export class ProjectAccessModule {}
