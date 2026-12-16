import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogAccessService } from '../catalog/services/catalog-access.service';
import { CatalogCodeService } from '../catalog/services/catalog-code.service';
import { CatalogPersistenceService } from '../catalog/services/catalog-persistence.service';
import { ClientAccessService } from './services/client-access.service';
import { ClientChildrenController } from './controllers/client-children.controller';
import { ClientChildrenService } from './services/client-children.service';
import { ClientController } from './controllers/client.controller';
import { ClientRelationshipsService } from './services/client-relationships.service';
import { ClientPersistenceService } from './services/client-persistence.service';
import { ClientService } from './services/client.service';

@Module({
  imports: [AuthModule],
  controllers: [ClientController, ClientChildrenController],
  providers: [ClientService, ClientAccessService, ClientChildrenService, ClientRelationshipsService, ClientPersistenceService,
    CatalogCodeService, CatalogAccessService, CatalogPersistenceService],
  exports: [ClientService, ClientAccessService, ClientPersistenceService, CatalogCodeService, CatalogAccessService, CatalogPersistenceService],
})
export class ClientModule {}
