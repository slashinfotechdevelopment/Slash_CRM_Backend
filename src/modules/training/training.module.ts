import { TrainingDocumentsService } from './services/training-documents.service';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ClientModule } from '../clients/client.module';
import { CommercialDocumentsModule } from '../commercial-documents/commercial-documents.module';
import { DealsModule } from '../deals/deals.module';
import { TasksModule } from '../tasks/tasks.module';
import { QuotationModule } from '../quotations/quotation.module';
import { TrainingAttendanceService } from './services/training-attendance.service';
import { TrainingBatchesService } from './services/training-batches.service';
import { TrainingBatchesController } from './controllers/training-batches.controller';
import { TrainingCommercialService } from './services/training-commercial.service';
import { TrainingAccessModule } from './training-access.module';
import { TrainingDocumentsController } from './controllers/training-documents.controller';
import { TrainingEnrollmentsService } from './services/training-enrollments.service';
import { TrainingLearningService } from './services/training-learning.service';
import { TrainingOperationsController } from './controllers/training-operations.controller';
import { TrainingProgressService } from './services/training-progress.service';
import { TrainingQueriesService } from './services/training-queries.service';
import { TrainingQueriesController } from './controllers/training-queries.controller';
import { TrainingScheduleService } from './services/training-schedule.service';
import { TrainingStipendsService } from './services/training-stipends.service';

@Module({
  imports: [AuthModule, ClientModule, DealsModule, QuotationModule, CommercialDocumentsModule, TrainingAccessModule, TasksModule],
  exports: [TrainingProgressService],
  controllers: [TrainingBatchesController, TrainingOperationsController, TrainingQueriesController, TrainingDocumentsController],
  providers: [TrainingDocumentsService, TrainingBatchesService, TrainingQueriesService, TrainingEnrollmentsService, TrainingCommercialService, TrainingScheduleService,
    TrainingAttendanceService, TrainingLearningService, TrainingProgressService, TrainingStipendsService],
})
export class TrainingModule {}
