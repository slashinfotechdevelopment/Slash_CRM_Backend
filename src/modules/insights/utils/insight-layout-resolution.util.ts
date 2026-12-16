import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { choice, integer, object } from '../../settings/utils/settings-input.util';
import { sectionKeys, type Section, type WidgetDefinition } from '../types/insight-contract.types';
import { widgetByKey, widgets } from '../constants/insight-widget-registry.constants';

export const targetTypes = ['SYSTEM', 'ROLE', 'DEPARTMENT', 'EMPLOYEE'] as const;
export type TargetType = typeof targetTypes[number];
const availability = ['optional', 'mandatory', 'disabled'] as const;
export type LayoutEntry = { key: string; availability: typeof availability[number] };
export type Preference = { key: string; visible: boolean };
export type Layout = { targetType: TargetType; targetId: string; priority: number; active: boolean;
  section: string | null; widgets: Prisma.JsonValue; revision: number };

export function boolean(input: unknown) {
  if (typeof input !== 'boolean') throw new BadRequestException('Expected an enabled or disabled value.');
  return input;
}

function entries<T>(value: unknown, parse: (entry: unknown) => T & { key: string }) {
  if (!Array.isArray(value) || value.length > widgets.length) throw new BadRequestException('Invalid widget list size.');
  const parsed = value.map(parse);
  if (new Set(parsed.map(entry => entry.key)).size !== parsed.length)
    throw new BadRequestException('Each widget can appear once.');
  return parsed;
}

function widgetKey(value: unknown) {
  if (typeof value !== 'string' || !widgetByKey.get(value)?.configurable)
    throw new BadRequestException('Invalid widget key.');
  return value;
}

export function layoutChanges(input: unknown) {
  const body = object(input, ['revision', 'priority', 'active', 'section', 'widgets']);
  return { revision: integer(body.revision, 'revision', 0, 2147483646),
    priority: integer(body.priority, 'priority', -1000, 1000), active: boolean(body.active),
    section: body.section == null ? null : choice(body.section, sectionKeys, 'default section'),
    widgets: entries(body.widgets, value => {
      const entry = object(value, ['key', 'availability']);
      return { key: widgetKey(entry.key), availability: choice(entry.availability, availability, 'widget availability') };
    }) };
}

export function preferenceChanges(input: unknown) {
  const body = object(input, ['revision', 'section', 'widgets']);
  return { revision: integer(body.revision, 'revision', 0, 2147483646),
    section: body.section == null ? null : choice(body.section, sectionKeys, 'default section'),
    widgets: entries(body.widgets, value => {
      const entry = object(value, ['key', 'visible']);
      return { key: widgetKey(entry.key), visible: boolean(entry.visible) };
    }) };
}

type ResolvedWidget = WidgetDefinition & { mandatory: boolean; visible: boolean };

export function resolveLayout(authorized: WidgetDefinition[], candidates: Layout[],
  preference?: { section: string | null; widgets: Prisma.JsonValue } | null) {
  const layouts = candidates.filter(layout => layout.active).sort((a, b) =>
    targetTypes.indexOf(b.targetType) - targetTypes.indexOf(a.targetType) ||
    b.priority - a.priority || (a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0));
  const available = new Map(authorized.map(widget => [widget.key, widget]));
  const resolved = new Map<string, ResolvedWidget>();
  const disabled = new Set<string>();
  for (const layout of layouts) {
    for (const entry of layout.widgets as LayoutEntry[]) {
      const widget = available.get(entry.key);
      if (!widget || resolved.has(entry.key) || disabled.has(entry.key)) continue;
      if (entry.availability === 'disabled') disabled.add(entry.key);
      else resolved.set(entry.key, { ...widget, mandatory: entry.availability === 'mandatory', visible: true });
    }
  }
  for (const widget of authorized) {
    if (!resolved.has(widget.key) && !disabled.has(widget.key))
      resolved.set(widget.key, { ...widget, mandatory: false, visible: true });
  }
  const ordered: ResolvedWidget[] = [];
  for (const entry of (preference?.widgets ?? []) as Preference[]) {
    const widget = resolved.get(entry.key);
    if (!widget) continue;
    ordered.push({ ...widget, visible: widget.mandatory || entry.visible });
    resolved.delete(entry.key);
  }
  ordered.push(...resolved.values());
  const sections = sectionKeys.filter(key => ordered.some(widget => widget.section === key));
  const order = [preference?.section, ...layouts.map(layout => layout.section), 'my-work'];
  const section = order.find(key => sections.includes(key as Section)) as Section | undefined;
  return { widgets: ordered, sections, section: section ?? sections[0] ?? null };
}
