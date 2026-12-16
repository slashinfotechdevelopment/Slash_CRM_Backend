import { Injectable } from '@nestjs/common';
import { CatalogProgramPlansService } from './catalog-course-plans.service';
import { CatalogInternshipsService } from './catalog-internships.service';
import { CatalogPersistenceService } from './catalog-persistence.service';
import { CatalogCodeService } from './catalog-code.service';

@Injectable()
export class CatalogInternshipPlansService extends CatalogProgramPlansService {
  constructor(internships: CatalogInternshipsService, db: CatalogPersistenceService, codes: CatalogCodeService) {
    super(internships, db, codes, true);
  }
}