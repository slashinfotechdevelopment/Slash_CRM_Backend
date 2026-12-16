import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { LeadCodeService } from './services/lead-code.service';
import { LeadsService } from './services/leads.service';
import { LeadActivitiesService } from './services/lead-activities.service';
import { LeadFollowUpsService } from './services/lead-followups.service';
import { LeadSourcesService } from './services/lead-sources.service';
import { LeadPipelineService } from './services/lead-pipeline.service';
import { LeadsController } from './controllers/leads.controller';
import { LeadsPublicController } from './controllers/leads-public.controller';
import { LeadsActivityController } from './controllers/leads-activity.controller';
import { LeadsImportExportController } from './controllers/leads-import-export.controller';
import { LeadsPipelineController } from './controllers/leads-pipeline.controller';
import { CatalogAccessService } from '../catalog/services/catalog-access.service';
import { LeadCatalogService } from './services/lead-catalog.service';
import { LeadReadsService } from './services/lead-reads.service';
import { LeadWritesService } from './services/lead-writes.service';
import { LeadAssignmentService } from './services/lead-assignment.service';
import { LeadPipelineQueriesService } from './services/lead-pipeline-queries.service';
import { LeadImportsService } from './services/lead-imports.service';
import { LeadsCatalogController } from './controllers/leads-catalog.controller';

@Module({
  imports: [DatabaseModule, AuditModule, AuthModule],
  controllers: [
    LeadsCatalogController,
    LeadsPublicController, // Public route first
    LeadsActivityController,
    LeadsImportExportController,
    LeadsPipelineController,
    LeadsController,
  ],
  providers: [
    LeadImportsService,
    LeadAssignmentService,
    LeadPipelineQueriesService,
    CatalogAccessService,
    LeadCatalogService,
    LeadReadsService,
    LeadWritesService,
    LeadCodeService,
    LeadsService,
    LeadActivitiesService,
    LeadFollowUpsService,
    LeadSourcesService,
    LeadPipelineService,
  ],
  exports: [
    LeadCatalogService,
    LeadReadsService,
    LeadWritesService,
    LeadCodeService,
    LeadsService,
    LeadActivitiesService,
    LeadFollowUpsService,
    LeadSourcesService,
    LeadPipelineService,
  ],
})
export class LeadsModule {}

