import { SettingsAuditService } from './services/settings-audit.service';
import { DocumentSettingsPreviewService } from './documents/services/document-settings-preview.service';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { TasksModule } from '../tasks/tasks.module';
import { DocumentNumberingService } from './documents/services/document-numbering.service';
import { DocumentPreferencesService } from './documents/services/document-preferences.service';
import { DocumentSettingsController, DocumentSettingsSchemaGuard } from './documents/controllers/document-settings.controller';
import { FinanceSettingsService } from './services/finance-settings.service';
import { OrganizationSettingsService } from './services/organization-settings.service';
import { LogoUploadGuard, SettingsBrandController } from './controllers/settings-brand.controller';
import { SettingsBrandingService } from './services/settings-branding.service';
import { SettingsController } from './controllers/settings.controller';
import { SettingsSecretsService } from './services/settings-secrets.service';
import { SettingsStoreService } from './services/settings-store.service';
import { TaxSettingsService } from './services/tax-settings.service';

@Module({
  imports: [AuthModule, DatabaseModule, TasksModule],
  controllers: [SettingsController, SettingsBrandController, DocumentSettingsController],
  providers: [SettingsAuditService, DocumentSettingsPreviewService, SettingsStoreService, SettingsSecretsService, FinanceSettingsService, OrganizationSettingsService, TaxSettingsService, SettingsBrandingService, LogoUploadGuard,
    DocumentNumberingService, DocumentPreferencesService, DocumentSettingsSchemaGuard],
  exports: [DocumentNumberingService, SettingsStoreService, SettingsSecretsService],
})
export class SettingsModule {}
