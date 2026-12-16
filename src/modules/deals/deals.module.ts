import { Module } from '@nestjs/common';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { ClientModule } from '../clients/client.module';
import { LeadsModule } from '../leads/leads.module';
import { DealAccessService } from './services/deal-access.service';
import { DealAuditService } from './services/deal-audit.service';
import { DealCommercialService } from './services/deal-commercial.service';
import { DealConversionService } from './services/deal-conversion.service';
import { DealReadsService } from './services/deal-reads.service';
import { DealService } from './services/deal.service';
import { DealsController } from './controllers/deals.controller';
import { LeadBusinessConversionController } from './controllers/lead-business-conversion.controller';

@Module({
  imports: [AuthModule, AuditModule, ClientModule, LeadsModule],
  controllers: [DealsController, LeadBusinessConversionController],
  exports: [DealAccessService, DealCommercialService],
  providers: [DealAccessService, DealAuditService, DealCommercialService, DealConversionService, DealReadsService, DealService],
})
export class DealsModule {}
