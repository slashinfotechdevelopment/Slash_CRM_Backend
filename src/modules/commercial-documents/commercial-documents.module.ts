import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { TasksModule } from '../tasks/tasks.module';
import { CommercialMediaService } from './services/commercial-media.service';
import { CommercialPdfService } from './services/commercial-pdf.service';
import { DocumentTemplatesController } from './controllers/document-templates.controller';
import { DocumentTemplatesService } from './services/document-templates.service';
import { IssuedDocumentsService } from './services/issued-documents.service';

@Module({
  imports: [DatabaseModule, AuthModule, SettingsModule, TasksModule],
  providers: [CommercialPdfService, DocumentTemplatesService, IssuedDocumentsService, CommercialMediaService],
  controllers: [DocumentTemplatesController],
  exports: [CommercialPdfService, DocumentTemplatesService, IssuedDocumentsService, CommercialMediaService],
})
export class CommercialDocumentsModule {}
