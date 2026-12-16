import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { observeHttp } from './operational-metrics.config';
import type { NextFunction, Request, Response } from 'express';

const correlationHeader = 'X-Correlation-Id';
const ids = new WeakMap<Request, string>();
const databaseFailures = new WeakMap<Request, string>();
const safeDatabaseCodes = new Set(['P1001', 'P1017', 'P2024', 'P2028', 'P2037']);

export function recordDatabaseFailure(request: Request, code: unknown) {
  if (typeof code === 'string' && safeDatabaseCodes.has(code)) databaseFailures.set(request, code);
}

export function correlationId(request: Request) {
  const existing = ids.get(request);
  if (existing) return existing;
  const supplied = request.get?.(correlationHeader);
  const value = supplied && /^[a-zA-Z0-9_-]{8,64}$/.test(supplied) ? supplied : randomUUID().slice(0, 12);
  ids.set(request, value);
  return value;
}

export function requestLogging(request: Request, response: Response, next: NextFunction) {
  const id = correlationId(request);
  response.setHeader(correlationHeader, id);
  if (process.env.NODE_ENV !== 'test') {
    const start = performance.now();
    response.once('close', () => {
      const status = response.writableFinished ? response.statusCode : 499;
      const template: unknown = request.route?.path;
      const route = typeof template === 'string' && /^\/[a-zA-Z0-9_:/.*{}-]{0,200}$/.test(template)
        ? template : 'unmatched';
      const category = databaseFailures.get(request) ?? (status >= 500 ? 'server_error' : status === 429 ? 'rate_limit' :
        status === 499 ? 'client_closed' : status >= 400 ? 'client_error' : undefined);
      const durationMs = Math.round((performance.now() - start) * 1000) / 1000;
      if (process.env.NODE_ENV === 'production') observeHttp(status, durationMs);
      console.log(JSON.stringify({
        timestamp: new Date().toISOString(),
        severity: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
        correlationId: id, method: request.method, route, status, category,
        durationMs,
      }));
    });
  }
  next();
}
