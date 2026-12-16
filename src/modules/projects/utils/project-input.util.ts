import { BadRequestException } from '@nestjs/common';
import { TaskPriority } from '../../../generated/prisma/enums';
import { choice, dateOnly, decimal, idText, nullableText, requiredText, type Input } from '../../settings/utils/settings-input.util';

export const projectFields = ['name', 'description', 'scope', 'notes', 'category', 'departmentId', 'managerId',
  'responsibleId', 'priority', 'progressMethod', 'estimatedHours', 'plannedStart', 'plannedEnd'] as const;

export const optionalId = (value: unknown) => value === undefined || value === null ? null : idText(value);
export const optionalDay = (value: unknown, field: string) => value === undefined || value === null ? null : dateOnly(value, field);
export const hours = (value: unknown) => value === undefined || value === null ? null :
  decimal(value, 'estimated hours', 2, '9999999.99');

export function dateOrder(start: Date | null, end: Date | null) {
  if (start && end && end < start) throw new BadRequestException('The end date precedes the start date.');
}

export function projectFieldsFrom(body: Input) {
  const plannedStart = optionalDay(body.plannedStart, 'planned start');
  const plannedEnd = optionalDay(body.plannedEnd, 'planned completion');
  dateOrder(plannedStart, plannedEnd);
  return {
    name: requiredText(body.name, 'project name', 180),
    description: nullableText(body.description, 'project description', 12000),
    scope: nullableText(body.scope, 'customer-visible scope', 12000),
    notes: nullableText(body.notes, 'internal notes', 12000),
    category: nullableText(body.category, 'project category', 80),
    departmentId: idText(body.departmentId),
    managerId: idText(body.managerId), responsibleId: optionalId(body.responsibleId),
    priority: choice(body.priority ?? 'MEDIUM', Object.values(TaskPriority), 'priority'),
    progressMethod: choice(body.progressMethod ?? 'TASKS', ['TASKS', 'MILESTONES', 'MANUAL'], 'progress method'),
    estimatedHours: hours(body.estimatedHours), plannedStart, plannedEnd,
  };
}
