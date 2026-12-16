import { documentSettingsRoutes } from '../routes/document-settings.routes';
import { Body, CanActivate, Controller, ExecutionContext, Get, HttpCode, Injectable, Param, Patch, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard';
import { SettingsStoreService, type Actor } from '../../services/settings-store.service';
import { DocumentNumberingService, documentType } from '../services/document-numbering.service';
import { DocumentPreferencesService, preferenceKind } from '../services/document-preferences.service';
import { DocumentSettingsPreviewService } from '../services/document-settings-preview.service';

@Injectable()
export class DocumentSettingsSchemaGuard implements CanActivate {
  private ready = false;

  constructor(private readonly store: SettingsStoreService) {}

  async canActivate(context: ExecutionContext) {
    this.store.internal(context.switchToHttp().getRequest<{ user: Actor }>().user);
    if (this.ready) return true;
    const [schema] = await this.store.db.$queryRaw<Array<{ tables: bigint; applied: bigint }>>`SELECT COUNT(*) AS tables,
      (SELECT COUNT(*) FROM _prisma_migrations WHERE migration_name='20261128130000_add_document_settings'
        AND finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied
      FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN
      ('organization_document_numbering','organization_document_numbers','organization_document_preferences')`;
    if (Number(schema?.tables) !== 3 || Number(schema.applied) !== 1)
      throw new ServiceUnavailableException('Document Settings are awaiting database deployment.');
    this.ready = true;
    return true;
  }
}

@ApiTags('Document Settings')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, DocumentSettingsSchemaGuard)
@Controller(documentSettingsRoutes.prefix)
export class DocumentSettingsController {
  constructor(
    private readonly numbers: DocumentNumberingService,
    private readonly preferences: DocumentPreferencesService,
    private readonly documentSettingsPreviewService: DocumentSettingsPreviewService,
  ) {}

  @Get(documentSettingsRoutes.listPath)
  list(@CurrentUser() actor: Actor) { return this.numbers.list(actor); }

  @Patch(documentSettingsRoutes.saveNumberingPath)
  saveNumbering(@CurrentUser() actor: Actor, @Param('type') type: string, @Body() body: unknown) {
    return this.numbers.save(actor, documentType(type), body);
  }

  @Get(documentSettingsRoutes.preferencePath)
  preference(@CurrentUser() actor: Actor, @Param('kind') kind: string) {
    return this.preferences.read(actor, preferenceKind(kind));
  }

  @Patch(documentSettingsRoutes.savePreferencePath)
  savePreference(@CurrentUser() actor: Actor, @Param('kind') kind: string, @Body() body: unknown) {
    return this.preferences.save(actor, preferenceKind(kind), body);
  }

  @Get(documentSettingsRoutes.optionsPath)
  options(@CurrentUser() actor: Actor) { return this.preferences.options(actor); }

  @Post(documentSettingsRoutes.previewPath)
  @HttpCode(200)
  preview(@CurrentUser() actor: Actor, @Body() input: unknown) {
    return this.documentSettingsPreviewService.preview(actor, input);
  }
}
