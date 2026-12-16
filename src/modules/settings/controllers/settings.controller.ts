import { settingsRoutes } from '../routes/settings.routes';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { FinanceSettingsService } from '../services/finance-settings.service';
import { OrganizationSettingsService } from '../services/organization-settings.service';
import { type Actor } from '../services/settings-store.service';
import { TaxSettingsService } from '../services/tax-settings.service';
import { SettingsAuditService } from '../services/settings-audit.service';

@ApiTags('Organization Settings')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller(settingsRoutes.prefix)
export class SettingsController {
  constructor(
    private readonly organization: OrganizationSettingsService,
    private readonly financial: FinanceSettingsService,
    private readonly tax: TaxSettingsService,
    private readonly settingsAuditService: SettingsAuditService,
  ) {}

  @Get(settingsRoutes.experiencePath)
  experience(@CurrentUser() actor: Actor) { return this.organization.experience(actor); }

  @Get(settingsRoutes.profilePath)
  profile(@CurrentUser() actor: Actor) { return this.organization.profile(actor); }

  @Patch(settingsRoutes.updateProfilePath)
  updateProfile(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.organization.updateProfile(actor, body); }

  @Get(settingsRoutes.generalPath)
  general(@CurrentUser() actor: Actor) { return this.organization.general(actor); }

  @Patch(settingsRoutes.updateGeneralPath)
  updateGeneral(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.organization.updateGeneral(actor, body); }

  @Get(settingsRoutes.financePath)
  finance(@CurrentUser() actor: Actor) { return this.financial.finance(actor); }

  @Patch(settingsRoutes.financeUpdatePath)
  financeUpdate(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.financial.updateFinance(actor, body); }

  @Get(settingsRoutes.banksPath)
  banks(@CurrentUser() actor: Actor, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.financial.banks(actor, page, limit);
  }

  @Get(settingsRoutes.bankPath)
  bank(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.financial.bank(actor, id); }

  @Post(settingsRoutes.createBankPath)
  createBank(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.financial.saveBank(actor, body); }

  @Patch(settingsRoutes.updateBankPath)
  updateBank(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.financial.saveBank(actor, body, id);
  }

  @Get(settingsRoutes.methodsPath)
  methods(@CurrentUser() actor: Actor, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.financial.paymentList(actor, 'methods', page, limit);
  }

  @Get(settingsRoutes.termsPath)
  terms(@CurrentUser() actor: Actor, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.financial.paymentList(actor, 'terms', page, limit);
  }

  @Post(settingsRoutes.createMethodPath)
  createMethod(@CurrentUser() actor: Actor, @Body() body: unknown) {
    return this.financial.savePayment(actor, 'methods', body);
  }

  @Patch(settingsRoutes.updateMethodPath)
  updateMethod(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.financial.savePayment(actor, 'methods', body, id);
  }

  @Post(settingsRoutes.createTermsPath)
  createTerms(@CurrentUser() actor: Actor, @Body() body: unknown) {
    return this.financial.savePayment(actor, 'terms', body);
  }

  @Patch(settingsRoutes.updateTermsPath)
  updateTerms(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.financial.savePayment(actor, 'terms', body, id);
  }

  @Get(settingsRoutes.codesPath)
  codes(@CurrentUser() actor: Actor, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.tax.codes(actor, page, limit);
  }

  @Post(settingsRoutes.createCodePath)
  createCode(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.tax.createCode(actor, body); }

  @Get(settingsRoutes.versionsPath)
  versions(@CurrentUser() actor: Actor, @Param('code') code: string,
    @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.tax.versions(actor, code, page, limit);
  }

  @Post(settingsRoutes.createVersionPath)
  createVersion(@CurrentUser() actor: Actor, @Param('code') code: string, @Body() body: unknown) {
    return this.tax.saveVersion(actor, body, { code });
  }

  @Patch(settingsRoutes.updateVersionPath)
  updateVersion(@CurrentUser() actor: Actor, @Param('versionId') versionId: string, @Body() body: unknown) {
    return this.tax.saveVersion(actor, body, { versionId });
  }

  @Post(settingsRoutes.publishPath)
  @HttpCode(200)
  publish(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.tax.publish(actor, id, body);
  }

  @Post(settingsRoutes.retirePath)
  @HttpCode(200)
  retire(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.tax.retire(actor, id, body);
  }

  @Post(settingsRoutes.previewPath)
  @HttpCode(200)
  preview(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.tax.preview(actor, body); }

  @Get(settingsRoutes.auditPath)
  audit(@CurrentUser() actor: Actor, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.settingsAuditService.audit(actor, page, limit);
  }
}
