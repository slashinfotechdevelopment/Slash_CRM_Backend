import { TasksModule } from '../tasks/tasks.module';
import { CatalogMediaController, CatalogMediaUploadGuard } from './controllers/catalog-media.controller';
import { CatalogMediaService } from './services/catalog-media.service';
import { CatalogMediaOwnerAccessService } from './services/catalog-media-owner-access.service';
import { CatalogMediaRecordsService } from './services/catalog-media-records.service';
import { CatalogMediaFilesService } from './services/catalog-media-files.service';
import { CatalogInternshipsController } from './controllers/catalog-internships.controller';
import { CatalogInternshipPlansController } from './controllers/catalog-internship-plans.controller';
import { CatalogInternshipsService } from './services/catalog-internships.service';
import { CatalogInternshipPlansService } from './services/catalog-internship-plans.service';
import { CatalogCourseSyllabusController } from './controllers/catalog-course-syllabus.controller';
import { CatalogCourseSyllabusService } from './services/catalog-course-syllabus.service';
import { CatalogCoursePlansController } from './controllers/catalog-course-plans.controller';
import { CatalogCoursePlansService } from './services/catalog-course-plans.service';
import { CatalogCoursesController } from './controllers/catalog-courses.controller';
import { CatalogCoursesService } from './services/catalog-courses.service';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogAccessService } from './services/catalog-access.service';
import { CatalogCodeService } from './services/catalog-code.service';
import { CatalogLookupsController } from './controllers/catalog-lookups.controller';
import { CatalogMastersController } from './controllers/catalog-masters.controller';
import { CatalogMastersService } from './services/catalog-masters.service';
import { CatalogOfferingsController } from './controllers/catalog-offerings.controller';
import { CatalogOfferingsService } from './services/catalog-offerings.service';
import { CatalogPersistenceService } from './services/catalog-persistence.service';
import { CatalogAssignmentsController } from './controllers/catalog-assignments.controller';
import { CatalogAssignmentAccessService } from './services/catalog-assignment-access.service';
import { CatalogAssignmentQueriesService } from './services/catalog-assignment-queries.service';
import { CatalogAssignmentMutationsService } from './services/catalog-assignment-mutations.service';

@Module({
  imports: [AuthModule, TasksModule],
  controllers: [
    CatalogAssignmentsController,
    CatalogMediaController,
    CatalogInternshipsController,
    CatalogInternshipPlansController,
    CatalogLookupsController,
    CatalogOfferingsController,
    CatalogCoursesController,
    CatalogCoursePlansController,
    CatalogCourseSyllabusController,
    CatalogMastersController,
  ],
  providers: [
    CatalogAssignmentAccessService,
    CatalogAssignmentQueriesService,
    CatalogAssignmentMutationsService,
    CatalogMediaService,
    CatalogMediaUploadGuard,
    CatalogMediaOwnerAccessService,
    CatalogMediaRecordsService,
    CatalogMediaFilesService,
    CatalogInternshipsService,
    CatalogInternshipPlansService,
    CatalogAccessService,
    CatalogCodeService,
    CatalogCoursesService,
    CatalogCoursePlansService,
    CatalogCourseSyllabusService,
    CatalogMastersService,
    CatalogOfferingsService,
    CatalogPersistenceService,
  ],
})
export class CatalogModule {}
