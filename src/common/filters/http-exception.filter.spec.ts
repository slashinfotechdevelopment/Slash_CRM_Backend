import { BadRequestException, ConflictException, ForbiddenException, HttpException, UnauthorizedException } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { Prisma } from '../../generated/prisma/client';
import { requestLogging } from '../config/request-logging.config';
import { HttpExceptionFilter } from './http-exception.filter';

const secret = 'fixture-password-never-public';
const dbDetails = 'mysql://fixture:' + secret + '@fixture.invalid/crm';
const known = (code: string, message = dbDetails, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError(message, { code, clientVersion: 'fixture', meta });

function handle(error: unknown, url = '/api/insights/dashboard/my-work', correlation = 'fixture-request-17') {
  const headers = new Map();
  const request = { url, path: url, method: 'GET', get: () => correlation,
    route: { path: '/api/insights/dashboard/:section' } } as unknown as Request;
  const response = Object.assign(new EventEmitter(), {
    writableFinished: true, statusCode: 200,
    status: jest.fn(function (this: Response, status: number) { this.statusCode = status; return this; }),
    json: jest.fn(),
    setHeader: (name: string, value: string) => headers.set(name, value),
    set: (values: Record<string, string>) => Object.entries(values).forEach(([name, value]) => headers.set(name, value)),
  });
  const host = { switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }) } as ArgumentsHost;
  const prior = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    requestLogging(request, response as unknown as Response, () => undefined);
    new HttpExceptionFilter().catch(error, host);
    response.emit('close');
    return { status: response.statusCode, body: response.json.mock.calls[0][0], headers,
      log: JSON.parse(log.mock.calls[0][0]) };
  } finally {
    process.env.NODE_ENV = prior;
    log.mockRestore();
  }
}

describe('Prisma HTTP exception classification', () => {
  it.each(['P1001', 'P1017', 'P2024', 'P2037'])('maps %s to a redacted availability response', code => {
    const result = handle(known(code, dbDetails, { password: secret }), '/api/billing/documents');
    expect(result.status).toBe(503);
    expect(result.body).toEqual({ success: false, message: 'Service unavailable.', errors: undefined });
    expect(result.log).toMatchObject({ status: 503, category: code, correlationId: 'fixture-request-17' });
    expect(result.headers.get('X-Correlation-Id')).toBe(result.log.correlationId);
    expect(result.headers.get('Retry-After')).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it('reads Prisma initialization errorCode and keeps credential configuration errors internal', () => {
    const init = (code: string) => new Prisma.PrismaClientInitializationError(dbDetails, 'fixture', code);
    expect(handle(init('P1001')).status).toBe(503);
    const badCredentials = handle(init('P1000'));
    expect(badCredentials.status).toBe(500);
    expect(JSON.stringify(badCredentials)).not.toContain(secret);
  });

  it('recognizes the exact transaction-manager startup timeout on a typed P2028', () => {
    const error = known('P2028', 'Transaction API error: Unable to start a transaction in the given time.');
    const result = handle(error);
    expect(result.status).toBe(503);
    expect(result.body.message).toBe('Service unavailable.');
    expect(result.log.category).toBe('P2028');
  });

  it.each([
    'A query cannot be executed on an expired transaction.',
    'Transaction not found. Transaction ID is invalid.',
    'A commit cannot be executed on a closed transaction.',
    'Unknown commit outcome. ' + dbDetails,
    'Unexpected prefix: Unable to start a transaction in the given time.',
  ])('keeps other transaction errors internal (%s)', message => {
    const result = handle(known('P2028', 'Transaction API error: ' + message), '/api/payments', 'bad correlation!');
    expect(result.status).toBe(500);
    expect(result.body.message).toBe('An internal error occurred while processing the request. Reference: ' + result.log.correlationId);
    expect(result.log).toMatchObject({ category: 'P2028', status: 500 });
    expect(result.headers.get('X-Correlation-Id')).toBe(result.log.correlationId);
    expect(JSON.stringify(result)).not.toContain(secret);
    const ordinaryRoute = handle(known('P2028', 'Transaction API error: ' + message));
    expect(ordinaryRoute.status).toBe(500);
    expect(ordinaryRoute.body.message).toBe('An internal system error occurred.');
    expect(ordinaryRoute.log).toMatchObject({ category: 'P2028', status: 500 });
  });

  it.each([
    ['P2002', 409, 'An entry with this reference already exists. Please provide unique information.'],
    ['P2003', 400, 'Cannot complete this action because other active records depend on this item. Please reassign or update dependent records first.'],
    ['P2025', 404, 'The requested item could not be found or has already been removed.'],
    ['P2009', 400, 'A database validation error occurred while processing this request.'],
  ] as const)('preserves %s business and validation mapping', (code, status, message) => {
    const result = handle(known(code, dbDetails, { target: ['reference'] }));
    expect(result.status).toBe(status);
    expect(result.body.message).toBe(message);
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it.each([
    [new BadRequestException(['Field is required.']), 400, 'Validation failed. Please verify the submitted information.'],
    [new BadRequestException('Business rule failed.'), 400, 'Business rule failed.'],
    [new UnauthorizedException('Authentication required.'), 401, 'Authentication required.'],
    [new ForbiddenException('Access denied.'), 403, 'Access denied.'],
    [new ConflictException('Existing application conflict.'), 409, 'Existing application conflict.'],
    [new HttpException('Custom response.', 418), 418, 'Custom response.'],
  ] as const)('preserves application responses with status %s', (error, status, message) => {
    const result = handle(error);
    expect(result.status).toBe(status);
    expect(result.body.message).toBe(message);
    if (Array.isArray((error.getResponse() as { message?: unknown }).message)) {
      expect(result.body.errors).toEqual(['Field is required.']);
    }
  });
});
