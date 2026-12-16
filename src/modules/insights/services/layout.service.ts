import { lookupQuery } from '../utils/insight-lookup.util';
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { choice, idText, integer, object } from '../../settings/utils/settings-input.util';
import type { Actor, Tx } from '../../settings/services/settings-store.service';
import { canManage, readGrants, requireInsight, widgetAllowed, type Grants } from './insight-access.service';
import { insightPermissions, sections } from '../types/insight-contract.types';
import { InsightLayoutRepository } from '../repositories/insight-layout.repository';
import { layoutChanges, preferenceChanges, resolveLayout, targetTypes, type TargetType } from '../utils/insight-layout-resolution.util';
import { reportAllowed, reports } from '../constants/insight-report-catalog.constants';
import { widgets } from '../constants/insight-widget-registry.constants';

@Injectable()
export class LayoutService {
  constructor(private readonly db: PrismaService, private readonly repository: InsightLayoutRepository) {}

  async layout(tx: Tx, actor: Actor, grants: Grants) {
    const defaults = await this.repository.applicable(tx, actor.sub);
    const preferences = await tx.dashboardPreference.findUnique({ where: { userId: actor.sub } });
    const permitted = widgets.filter(widget => widgetAllowed(widget, grants));
    return { ...resolveLayout(permitted, defaults, preferences), revision: preferences?.revision ?? 0 };
  }

  overview(actor: Actor) {
    return this.db.$transaction(async tx => {
      const grants = await readGrants(tx, actor);
      const layout = await this.layout(tx, actor, grants);
      return { ...layout, sections: layout.sections.map(key => ({ key, label: sections[key] })),
        canManage: canManage(grants),
        reports: grants.can(insightPermissions.reports) ? reports.filter(report => reportAllowed(report, grants)).map(report => ({
          ...report, canExport: grants.can(insightPermissions.export) && (!report.exportPermission || grants.can(report.exportPermission)),
        })) : [] };
    });
  }

  preferences(actor: Actor, input: unknown, reset = false) {
    const parsed = reset ? { revision: integer(object(input, ['revision']).revision, 'revision', 0, 2147483646),
      section: null, widgets: [] } : preferenceChanges(input);
    return this.db.$transaction(async tx => {
      const grants = await readGrants(tx, actor);
      const allowed = resolveLayout(widgets.filter(widget => widgetAllowed(widget, grants)), await this.repository.applicable(tx, actor.sub));
      const entries = new Map(allowed.widgets.map(widget => [widget.key, widget]));
      if (parsed.section && !allowed.sections.includes(parsed.section)) throw new BadRequestException('The selected section is unavailable.');
      for (const entry of parsed.widgets) {
        const widget = entries.get(entry.key);
        if (!widget || widget.mandatory && !entry.visible)
          throw new BadRequestException('The requested widget change is unavailable.');
      }
      return this.repository.savePreference(tx, actor, parsed);
    });
  }

  targets(actor: Actor, targetType: unknown, input: unknown) {
    const type = choice(targetType, targetTypes, 'layout target type');
    const { selected, window } = lookupQuery(input);
    return this.db.$transaction(async tx => {
      await this.requireManager(tx, actor);
      const options = { where: { deletedAt: null, status: 'ACTIVE' as const, name: { contains: window.search } },
        select: { id: true, name: true }, orderBy: [{ name: 'asc' as const }, { id: 'asc' as const }],
        take: window.take, skip: window.skip };
      switch (type) {
        case 'SYSTEM': return [{ id: 'system', name: 'System default' }];
        case 'ROLE': return tx.role.findMany(options);
        case 'DEPARTMENT': return tx.department.findMany(options);
        case 'EMPLOYEE': {
          const where = { ...options.where, authenticationRetiredAt: null, userType: { code: 'EMPLOYEE', status: 'ACTIVE' as const } };
          const users = await tx.user.findMany({ ...options, where });
          if (selected && !users.some(user => user.id === selected)) {
            const found = await tx.user.findFirst({ where: { ...where, id: selected, name: undefined }, select: options.select });
            if (found) users.push(found);
          }
          return users;
        }
      }
    });
  }

  configuration(actor: Actor, type: TargetType, id: string) {
    const targetType = choice(type, targetTypes, 'layout target type');
    return this.db.$transaction(async tx => {
      await this.requireManager(tx, actor);
      const targetId = await this.repository.target(tx, targetType, id);
      const saved = await tx.dashboardLayout.findUnique({ where: { targetType_targetId: { targetType, targetId } } });
      return { layout: saved ?? { targetType, targetId, revision: 0, section: null, active: false, priority: 0, widgets: [] }, widgets };
    });
  }

  save(actor: Actor, type: TargetType, id: string, input: unknown, reset = false) {
    const targetType = choice(type, targetTypes, 'layout target type');
    const parsed = reset ? { revision: integer(object(input, ['revision']).revision, 'revision', 0, 2147483646),
      section: null, widgets: [], active: false, priority: 0 } : layoutChanges(input);
    return this.db.$transaction(async tx => {
      await this.requireManager(tx, actor);
      const targetId = await this.repository.target(tx, targetType, id);
      return this.repository.saveLayout(tx, actor, { ...parsed, targetType, targetId });
    });
  }

  preview(actor: Actor, employeeId: string, input: unknown) {
    const body = object(input, ['targetType', 'targetId', 'layout']);
    const targetType = choice(body.targetType, targetTypes, 'layout target type');
    const next = layoutChanges(body.layout);
    return this.db.$transaction(async tx => {
      await this.requireManager(tx, actor);
      const subject = await this.repository.employee(tx, idText(employeeId));
      const targetId = await this.repository.target(tx, targetType, body.targetId);
      const grants = await readGrants(tx, subject);
      const applicable = await this.repository.applicable(tx, subject.sub);
      const matches = targetType === 'SYSTEM' || targetType === 'EMPLOYEE' && targetId === subject.sub ||
        targetType === 'ROLE' && Boolean(await tx.userRole.count({ where: { userId: subject.sub, roleId: targetId } })) ||
        targetType === 'DEPARTMENT' && Boolean(await tx.userDepartment.count({ where: { userId: subject.sub, departmentId: targetId } }));
      const others = applicable.filter(row => row.targetType !== targetType || row.targetId !== targetId);
      return { applies: matches, ...resolveLayout(widgets.filter(widget => widgetAllowed(widget, grants)),
        matches ? [...others, { ...next, targetType, targetId }] : applicable) };
    });
  }

  private async requireManager(tx: Tx, actor: Actor) {
    requireInsight(await readGrants(tx, actor), insightPermissions.manage, true);
  }
}
