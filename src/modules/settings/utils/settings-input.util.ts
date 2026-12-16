import { BadRequestException, PreconditionFailedException } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';

export type Input = Record<string, unknown>;
export function bad(field: string): never {
  throw new BadRequestException('Invalid or missing ' + field + '.');
}

export function object(value: unknown, allowed: readonly string[]): Input {
  if (!value || typeof value !== 'object' || Array.isArray(value)) bad('request body');
  const body = value as Input;
  if (Object.keys(body).some(key => !allowed.includes(key))) bad('request field');
  return body;
}

export function requiredText(value: unknown, field: string, max: number, pattern?: RegExp) {
  if (typeof value !== 'string') bad(field);
  const text = value.trim();
  if (!text || text.length > max || (pattern && !pattern.test(text))) bad(field);
  return text;
}

export function nullableText(value: unknown, field: string, max: number, pattern?: RegExp) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return requiredText(value, field, max, pattern);
}

export function choice<T extends string>(value: unknown, values: readonly T[], field: string): T {
  if (typeof value !== 'string' || !values.includes(value as T)) bad(field);
  return value as T;
}

export function integer(value: unknown, field: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) bad(field);
  return value;
}

export function decimal(value: unknown, field: string, scale: number, max: string) {
  if (typeof value !== 'string' || !new RegExp('^\\d{1,14}(?:\\.\\d{1,' + scale + '})?$').test(value)) bad(field);
  const amount = new Prisma.Decimal(value);
  if (amount.gt(max)) bad(field);
  return amount;
}

export function dateOnly(value: unknown, field: string) {
  const text = requiredText(value, field, 10, /^\d{4}-\d{2}-\d{2}$/);
  const day = new Date(text + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== text) bad(field);
  return day;
}

export function checkVersion(value: unknown, current: number) {
  if (integer(value, 'version', 0, 2147483646) !== current)
    throw new PreconditionFailedException('These settings changed. Reload before saving.');
}

export function pageNumbers(page: unknown, limit: unknown) {
  const parsed = (value: unknown, fallback: number, max: number) =>
    value === undefined ? fallback : integer(typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
      'pagination', 1, max);
  const pageNumber = parsed(page, 1, 10000), size = parsed(limit, 25, 100);
  return { page: pageNumber, size, skip: (pageNumber - 1) * size };
}

export const idText = (value: unknown) => requiredText(value, 'record identifier', 30, /^[a-zA-Z0-9]+$/);
export const codeText = (value: unknown) => requiredText(value, 'code', 40).toUpperCase().match(/^[A-Z0-9][A-Z0-9_-]*$/)?.[0] ?? bad('code');
export const optionalBool = (value: unknown) => value === undefined ? false :
  typeof value === 'boolean' ? value : bad('boolean flag');
