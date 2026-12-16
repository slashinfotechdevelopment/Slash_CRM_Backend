import { Injectable } from '@nestjs/common';
import { CatalogAccessService } from './catalog-access.service';
import { CatalogCodeService } from './catalog-code.service';
import { CatalogOfferingsService } from './catalog-offerings.service';
import { CatalogPersistenceService } from './catalog-persistence.service';
import { CatalogProgramsService } from './catalog-programs.service';

@Injectable()
export class CatalogInternshipsService extends CatalogProgramsService<'internship'> {
  constructor(db: CatalogPersistenceService, access: CatalogAccessService, codes: CatalogCodeService, offerings: CatalogOfferingsService) {
    super(db, access, codes, offerings, 'internship');
  }
}
