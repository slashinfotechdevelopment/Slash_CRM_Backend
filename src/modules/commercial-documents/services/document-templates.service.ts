import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { checkVersion, choice, idText, nullableText, object, requiredText } from '../../settings/utils/settings-input.util';
import { type Actor, SettingsStoreService, type Tx } from '../../settings/services/settings-store.service';
import { commercialPermissions as p } from '../constants/document-permissions.constants';
import { builtIn, type CommercialType, configuration, styles, types } from '../utils/document-template-config.util';

const actions = ['edit', 'publish', 'activate', 'deactivate', 'archive', 'default'] as const;
const builtId = (type: CommercialType, style: string) => type.toLowerCase() + '-' + style.toLowerCase();
const systemLayouts = (type: CommercialType) => styles.map(style => ({ id: builtId(type, style),
  name: style[0] + style.slice(1).toLowerCase(), documentType: type, active: true, system: true, configuration: builtIn(style) }));

@Injectable()
export class DocumentTemplatesService {
  constructor(private readonly store: SettingsStoreService) {}

  list(actor: Actor, rawType: string) {
    const type = choice(rawType, types, 'document type');
    return this.store.read(actor, p.templateView, async tx => {
      const [templates, current] = await Promise.all([tx.documentTemplate.findMany({ where: { documentType: type },
        include: { versions: { orderBy: { version: 'desc' } } }, orderBy: { name: 'asc' } }),
      tx.documentTemplateDefault.findUnique({ where: { documentType: type } })]);
      return { templates, system: systemLayouts(type), defaultId: current?.templateId ?? builtId(type, 'CORPORATE') };
    });
  }

  create(actor: Actor, input: unknown) {
    const body = object(input, ['type', 'name', 'description', 'configuration', 'duplicateId']);
    const type = choice(body.type, types, 'document type');
    const name = requiredText(body.name, 'template name', 120);
    const description = nullableText(body.description, 'description', 500);
    if (/^system\s*\//i.test(name)) throw new ConflictException('System template names are reserved.');
    return this.store.write(actor, p.templateEdit, async tx => {
      const system = systemLayouts(type).find(item => item.id === body.duplicateId);
      const duplicate = body.duplicateId && !system ? await tx.documentTemplateVersion.findFirst({
        where: { templateId: idText(body.duplicateId), template: { documentType: type }, publishedAt: { not: null } },
        orderBy: { version: 'desc' } }) : null;
      if (body.duplicateId && !system && !duplicate) throw new NotFoundException('Published template not found.');
      const config = configuration(duplicate?.configuration ?? system?.configuration ?? body.configuration, type);
      const template = await tx.documentTemplate.create({ data: { documentType: type, name, description,
        versions: { create: { version: 1, configuration: config } } } });
      await this.store.audit(tx, actor, 'DocumentTemplate', template.id, 'CREATE', { version: 1 });
      return template;
    });
  }

  change(actor: Actor, rawId: string, rawAction: string, input: unknown) {
    const action = choice(rawAction, actions, 'template operation');
    const body = object(input, action === 'edit' ? ['version', 'name', 'description', 'configuration'] : ['version']);
    const permission = { edit: p.templateEdit, publish: p.templatePublish, activate: p.templatePublish,
      deactivate: p.templatePublish, archive: p.templateArchive, default: p.templatePublish }[action];
    return this.store.write(actor, permission, async tx => {
      const id = idText(rawId);
      const current = await tx.documentTemplate.findFirst({ where: { id, archivedAt: null },
        include: { versions: { orderBy: { version: 'desc' }, take: 1 }, defaultFor: true } });
      if (!current || /^system\s*\//i.test(current.name)) throw new NotFoundException('Template not found.');
      const type = choice(current.documentType, types, 'document type');
      const latest = current.versions[0];
      checkVersion(body.version, current.version);
      if (['deactivate', 'archive'].includes(action) && current.defaultFor)
        await tx.documentTemplateDefault.delete({ where: { documentType: type } });
      if (action === 'edit') {
        const values = configuration(body.configuration, type);
        if (latest.publishedAt) await tx.documentTemplateVersion.create({
          data: { templateId: id, version: latest.version + 1, configuration: values } });
        else await tx.documentTemplateVersion.update({ where: { id: latest.id }, data: { configuration: values } });
      }
      if (action === 'publish') {
        if (latest.publishedAt) throw new ConflictException('This template version is already published.');
        await tx.documentTemplateVersion.update({ where: { id: latest.id },
          data: { publishedAt: new Date(), publishedById: actor.sub } });
      }
      if (action === 'activate' && !await tx.documentTemplateVersion.count({ where: { templateId: id, publishedAt: { not: null } } }))
        throw new ConflictException('Publish a template version before activation.');
      if (action === 'default') {
        if (!current.active) throw new ConflictException('Activate the template before making it the default.');
        await tx.documentTemplateDefault.upsert({ where: { documentType: type }, create: { documentType: type, templateId: id },
          update: { templateId: id } });
      }
      const name = action === 'edit' ? requiredText(body.name, 'template name', 120) : null;
      if (name && /^system\s*\//i.test(name)) throw new ConflictException('System template names are reserved.');
      const saved = await tx.documentTemplate.update({ where: { id }, data: { version: { increment: 1 },
        ...(action === 'edit' ? { name: name!,
          description: nullableText(body.description, 'description', 500) } : {}),
        ...(['activate', 'deactivate', 'archive'].includes(action) ? { active: action === 'activate' } : {}),
        ...(action === 'archive' ? { archivedAt: new Date() } : {}) } });
      await this.store.audit(tx, actor, 'DocumentTemplate', id, 'UPDATE', { operation: action, version: saved.version });
      return saved;
    });
  }

  async select(tx: Tx, type: CommercialType, rawId?: unknown) {
    const preferred = await tx.documentTemplateDefault.findUnique({ where: { documentType: type } });
    const id = rawId ?? preferred?.templateId ?? builtId(type, 'CORPORATE');
    const system = systemLayouts(type).find(item => item.id === id);
    if (system) {
      const template = await tx.documentTemplate.upsert({ where: { documentType_name: { documentType: type, name: 'System / ' + system.name } },
        create: { id: system.id, documentType: type, name: 'System / ' + system.name, active: true }, update: {} });
      if (template.id !== system.id) throw new ConflictException('System template name is reserved.');
      return tx.documentTemplateVersion.upsert({ where: { templateId_version: { templateId: system.id, version: 1 } },
        create: { templateId: system.id, version: 1, configuration: configuration(system.configuration, type), publishedAt: new Date() },
        update: {} });
    }
    const version = await tx.documentTemplateVersion.findFirst({ where: { templateId: idText(id), publishedAt: { not: null },
      template: { documentType: type, active: true, archivedAt: null } }, orderBy: { version: 'desc' } });
    if (!version) throw new NotFoundException('Active published template not found.');
    return version;
  }

  systemDefault(actor: Actor, input: unknown) {
    const body = object(input, ['type', 'templateId']);
    const type = choice(body.type, types, 'document type');
    const system = systemLayouts(type).find(item => item.id === body.templateId);
    if (!system) throw new NotFoundException('System layout not found.');
    return this.store.write(actor, p.templatePublish, async tx => {
      await this.select(tx, type, system.id);
      await tx.documentTemplateDefault.upsert({ where: { documentType: type },
        create: { documentType: type, templateId: system.id }, update: { templateId: system.id } });
      await this.store.audit(tx, actor, 'DocumentTemplate', system.id, 'UPDATE', { operation: 'DEFAULT', documentType: type });
      return { defaultId: system.id };
    });
  }

  choices(actor: Actor, rawType: string) {
    this.store.internal(actor);
    const type = choice(rawType, types, 'document type');
    return this.store.db.$transaction(async tx => {
      const templates = await tx.documentTemplate.findMany({ where: { documentType: type, active: true, archivedAt: null,
        versions: { some: { publishedAt: { not: null } } }, NOT: { name: { startsWith: 'System / ' } } },
        select: { id: true, name: true }, orderBy: { name: 'asc' } });
      const preferred = await tx.documentTemplateDefault.findUnique({ where: { documentType: type } });
      return { items: [...systemLayouts(type).map(({ id, name }) => ({ id, name })), ...templates],
        defaultId: preferred?.templateId ?? builtId(type, 'CORPORATE') };
    });
  }

  async previewLayout(tx: Tx, type: CommercialType, rawId?: unknown) {
    const preferred = await tx.documentTemplateDefault.findUnique({ where: { documentType: type } });
    const key = rawId ?? preferred?.templateId ?? builtId(type, 'CORPORATE');
    const system = systemLayouts(type).find(layout => layout.id === key);
    if (system) return configuration(system.configuration, type);
    const version = await tx.documentTemplateVersion.findFirst({ where: { templateId: idText(key), publishedAt: { not: null },
      template: { documentType: type, active: true, archivedAt: null } }, orderBy: { version: 'desc' } });
    if (!version) throw new NotFoundException('Active published template not found.');
    return configuration(version.configuration, type);
  }

  preview(type: CommercialType, rawStyle?: unknown) {
    return configuration(builtIn(rawStyle === undefined ? 'CORPORATE' : choice(rawStyle, styles, 'layout style')), type);
  }
}
