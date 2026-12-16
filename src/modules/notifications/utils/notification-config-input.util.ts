import { BadRequestException } from '@nestjs/common';
import { NotificationChannel } from '../../../generated/prisma/enums';
import { choice, idText, integer, object, requiredText } from '../../settings/utils/settings-input.util';
import { allowedConditions, eventTypes, reminders } from '../repositories/notification-events.repository';

export const permission = {
  view: 'notification_center.view', preferences: 'notification_center.preferences', admin: 'notification_center.admin',
  rules: 'notification_center.rules', templates: 'notification_center.templates', reminders: 'notification_center.reminders',
  channels: 'notification_center.channels', history: 'notification_center.history', retry: 'notification_center.retry',
  retention: 'notification_center.retention',
} as const;

export const channels = Object.values(NotificationChannel);
export const strategies = ['SPECIFIC', 'OWNER', 'ASSIGNED', 'MANAGER', 'DEPARTMENT', 'ROLE', 'REQUESTER',
  'APPROVER', 'CUSTOMER', 'TRAINER', 'MENTOR', 'PARTICIPANT'] as const;
export type Strategy = typeof strategies[number];
export type RecipientRule = { strategy: Strategy; id?: string };
export const kindCode = (value: unknown) => choice(value, eventTypes, 'notification event');
const invalid = (field: string): never => { throw new BadRequestException('Invalid ' + field + '.'); };
export const bool = (value: unknown, field: string) => typeof value === 'boolean' ? value : invalid(field);
const version = (value: unknown) => integer(value, 'version', 0, 2147483646);

export function ruleInput(input: unknown) {
  const row = object(input, ['name', 'eventType', 'active', 'mandatory', 'channels', 'recipients', 'conditions', 'templateIds', 'version']);
  const eventType = kindCode(row.eventType);
  if (!Array.isArray(row.channels) || !row.channels.length || row.channels.length > 2) invalid('channels');
  if (!Array.isArray(row.recipients) || !row.recipients.length || row.recipients.length > 12) invalid('recipient strategies');
  const channelList = [...new Set((row.channels as unknown[]).map(value => choice(value, channels, 'channel')))];
  const recipients = (row.recipients as unknown[]).map(value => {
    const data = object(value, ['strategy', 'id']);
    const strategy = choice(data.strategy, strategies, 'recipient strategy');
    return strategy === 'SPECIFIC' || strategy === 'ROLE' ? { strategy, id: idText(data.id) } : { strategy };
  });
  const conditions = object(row.conditions ?? {}, ['status']);
  const status = conditions.status === undefined ? undefined : choice(conditions.status, allowedConditions[eventType] ?? [], 'event status condition');
  const templates = object(row.templateIds ?? {}, channels);
  const templateIds = Object.fromEntries(Object.entries(templates).map(([key, id]) => [key, idText(id)]));
  if (Object.keys(templateIds).some(key => !channelList.includes(key as NotificationChannel))) invalid('template channel');
  return { version: version(row.version), name: requiredText(row.name, 'name', 100), eventType, active: bool(row.active, 'active rule'),
    mandatory: bool(row.mandatory, 'mandatory classification'), channels: channelList, recipients,
    conditions: status ? { status } : {}, templateIds };
}

export const headerControl = (character: string) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127;

const textVariables = ['event', 'module', 'company', 'reference'] as const;
const pathVariables = [...textVariables, 'link'] as const;
export function templateVariables(eventType: string, channel: NotificationChannel) {
  return channel === 'EMAIL' || eventType.startsWith('support.') ? pathVariables : textVariables;
}

export function templateInput(input: unknown) {
  const row = object(input, ['name', 'eventType', 'channel', 'subject', 'message', 'active', 'version']);
  const eventType = kindCode(row.eventType), channel = choice(row.channel, channels, 'template channel');
  const subject = requiredText(row.subject, 'subject', 180), message = requiredText(row.message, 'message', 4000);
  if (Array.from(subject).some(headerControl) || /[<>]/.test(subject + message)) invalid('plain-text template');
  const re = /\{\{([a-z]+)\}\}/g;
  const allowed = templateVariables(eventType, channel);
  for (const text of [subject, message]) {
    for (const match of text.matchAll(re)) if (!(allowed as readonly string[]).includes(match[1])) invalid('template variable');
    if (/[{}]/.test(text.replace(re, ''))) invalid('template expression');
  }
  return { name: requiredText(row.name, 'name', 100), eventType, channel, subject, message,
    active: bool(row.active, 'active template'), version: version(row.version) };
}

export function reminderInput(input: unknown) {
  const row = object(input, ['eventType', 'mode', 'active', 'offsetMinutes', 'intervalMinutes', 'maximum', 'version']);
  const mode = choice(row.mode, ['BEFORE', 'OVERDUE'] as const, 'reminder mode');
  const maximum = integer(row.maximum, 'maximum occurrences', 1, 12);
  if (mode === 'BEFORE' && maximum !== 1) invalid('before-due recurrence');
  return { eventType: choice(row.eventType, reminders, 'reminder event'), mode, active: bool(row.active, 'active reminder'),
    offsetMinutes: integer(row.offsetMinutes, 'offset minutes', 0, 60 * 24 * 30),
    intervalMinutes: integer(row.intervalMinutes, 'interval minutes', 15, 60 * 24 * 30),
    maximum, version: version(row.version) };
}
