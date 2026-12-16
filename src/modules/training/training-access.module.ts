import { Module } from '@nestjs/common';
import { ClientModule } from '../clients/client.module';
import { TrainingAccessService } from './services/training-access.service';
import { TrainingWorkContextService } from './services/training-work-context.service';

@Module({ imports: [ClientModule], providers: [TrainingAccessService, TrainingWorkContextService], exports: [TrainingAccessService, TrainingWorkContextService] })
export class TrainingAccessModule {}
