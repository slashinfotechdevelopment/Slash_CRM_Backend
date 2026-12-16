import { documentTemplatesRoutes } from '../routes/document-templates.routes';
import { CommercialPrivacy } from '../interceptors/commercial-privacy.interceptor';
import { Body, Controller, Get, Header, Param, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { choice, object } from '../../settings/utils/settings-input.util';
import { type Actor, SettingsStoreService } from '../../settings/services/settings-store.service';
import { commercialPermissions as p } from '../constants/document-permissions.constants';
import { configuration, types } from '../utils/document-template-config.util';
import { DocumentTemplatesService } from '../services/document-templates.service';
import { IssuedDocumentsService } from '../services/issued-documents.service';

@Controller(documentTemplatesRoutes.prefix)
@UseGuards(JwtAuthGuard)
@UseInterceptors(CommercialPrivacy)
export class DocumentTemplatesController {
  constructor(private readonly templates: DocumentTemplatesService, private readonly docs: IssuedDocumentsService,
    private readonly store: SettingsStoreService) {}

  @Get()
  list(@CurrentUser() actor: Actor, @Query('type') type: string) { return this.templates.list(actor, type); }

  @Get(documentTemplatesRoutes.choicesPath)
  choices(@CurrentUser() actor: Actor, @Query('type') type: string) { return this.templates.choices(actor, type); }

  @Post()
  create(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.templates.create(actor, input); }

  @Post(documentTemplatesRoutes.systemDefaultPath)
  systemDefault(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.templates.systemDefault(actor, input); }

  @Post(documentTemplatesRoutes.previewPath) @Header('Cache-Control', 'no-store')
  async preview(@CurrentUser() actor: Actor, @Body() input: unknown) {
    const body = object(input, ['type', 'configuration']);
    const type = choice(body.type, types, 'document type');
    const layout = configuration(body.configuration, type);
    await this.store.read(actor, p.templateView, async () => undefined);
    return this.docs.draft(type, { subject: 'Layout preview', organization: { displayName: 'Organization name' },
      client: { displayName: 'Client name' }, sections: [{ type: 'heading', text: 'Section heading' },
        { type: 'paragraph', text: 'Structured document content appears here.' }],
      items: type === 'QUOTATION' ? [{ item: { key: 'layout-preview', description: 'Item description' } }] : [] }, layout, null);
  }

  @Post(documentTemplatesRoutes.changePath)
  change(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('action') action: string, @Body() input: unknown) {
    return this.templates.change(actor, id, action, input);
  }
}
