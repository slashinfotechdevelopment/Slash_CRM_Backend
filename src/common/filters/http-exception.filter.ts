import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,

} from '@nestjs/common';
import { correlationId as requestCorrelationId, recordDatabaseFailure } from '../config/request-logging.config';
import { Response, Request } from 'express';
import { ApiResponse } from '../interfaces/api-response.interface';
import { Prisma } from '../../generated/prisma/client';

const unavailableDatabaseCodes = new Set(['P1001', 'P1017', 'P2024', 'P2037']);
const transactionStartTimeout = 'Transaction API error: Unable to start a transaction in the given time.';

function isDatabaseUnavailable(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return unavailableDatabaseCodes.has(error.errorCode ?? '');
  }
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return unavailableDatabaseCodes.has(error.code) ||
    (error.code === 'P2028' && error.message === transactionStartTimeout);
}

const SENSITIVE_PATTERN = /(mysql|postgres|postgresql|mariadb|redis|amqp|smtp|smtps|https?):\/\/[^/\s:@]+:[^@\s]+@/gi;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi;
const LONG_TOKEN_PATTERN = /\b(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*[0-9])[A-Za-z0-9_-]{32,}\b/g;
const SECRET_KV_PATTERN = /\b(password|passcode|secret|token|authorization|cookie|api[-_]?key)\s*[:=]\s*\S+/gi;

function redactSensitiveText(msg: string): string {
  if (!msg || typeof msg !== 'string') return msg;
  return msg
    .replace(SENSITIVE_PATTERN, '$1://[redacted]:[redacted]@')
    .replace(BEARER_PATTERN, 'Bearer [redacted]')
    .replace(SECRET_KV_PATTERN, '$1=[redacted]')
    .replace(/\bcm[a-z0-9]{20,30}\b/gi, 'specified record')
    .replace(LONG_TOKEN_PATTERN, '[redacted]');
}

/**
 * Sanitizes technical database identifiers (CUIDs, UUIDs) and formats friendly messages for non-technical users.
 */
function humanizeErrorMessage(msg: string): string {
  if (!msg || typeof msg !== 'string') return msg;

  let cleaned = msg;

  // Replace technical "with ID 'cmw...'" or "with ID 'uuid...'" phrases
  cleaned = cleaned.replace(/with ID\s+['"][a-zA-Z0-9_-]{20,40}['"]/gi, '');
  cleaned = cleaned.replace(/with ID\s+['"][0-9a-fA-F-]{36}['"]/gi, '');

  // Strip standalone CUID / UUID tokens from prose
  cleaned = cleaned.replace(/\bcmw[a-z0-9]{20,30}\b/gi, 'specified record');
  cleaned = cleaned.replace(
    /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
    'specified record',
  );

  // Clean double spaces and awkward punctuation
  cleaned = cleaned.replace(/\s{2,}/g, ' ').replace(/\s+([.,!])/g, '$1').trim();

  return cleaned;
}

function legacyTimerConflict(exception: unknown, request: Request): string | undefined {
  if (request.method !== 'POST' || !/^\/api\/tasks\/[^/]+\/timer\/(?:play|resume)\/?$/i.test(request.path)) return;
  const error = exception as {
    code?: string;
    meta?: { modelName?: string; driverAdapterError?: { cause?: {
      code?: number; state?: string; originalMessage?: string;
    } } };
  } | undefined;
  const cause = error?.meta?.driverAdapterError?.cause;
  if (error?.code !== 'P2039' || error.meta?.modelName !== 'TaskTimeEntry' ||
      cause?.code !== 1644 || cause.state !== '45000') return;
  const message = cause.originalMessage;
  if (message === 'A shared Work Log timer is already running' ||
      message === 'Use the shared Work Log timer for Development Tasks' ||
      message === 'Training work requires the shared timer') return message;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const timerConflict = legacyTimerConflict(exception, request);
    const databaseUnavailable = isDatabaseUnavailable(exception);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'An unexpected error occurred. Please try again later.';
    let errors: any[] = [];

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === 'string') {
        message = humanizeErrorMessage(res);
      } else if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, any>;
        const rawMsg = resObj.message || exception.message;

        if (Array.isArray(resObj.message)) {
          // Class-validator messages
          errors = resObj.message.map((e: any) =>
            typeof e === 'string' ? humanizeErrorMessage(e) : e,
          );
          message = 'Validation failed. Please verify the submitted information.';
        } else if (resObj.errors && Array.isArray(resObj.errors)) {
          errors = resObj.errors.map((e: any) =>
            typeof e === 'string' ? humanizeErrorMessage(e) : e,
          );
          message = humanizeErrorMessage(rawMsg);
        } else {
          message = humanizeErrorMessage(String(rawMsg));
        }
      }
    } else if (timerConflict) {
      status = HttpStatus.CONFLICT;
      message = timerConflict;
    } else if (databaseUnavailable) {
      const code = exception instanceof Prisma.PrismaClientInitializationError
        ? exception.errorCode : (exception as Prisma.PrismaClientKnownRequestError).code;
      recordDatabaseFailure(request, code);
      status = HttpStatus.SERVICE_UNAVAILABLE;
      message = 'Service unavailable.';
    } else if ((exception as any)?.name === 'MulterError') {
      const multerErr = exception as any;
      if (multerErr.code === 'LIMIT_FILE_SIZE') {
        status = HttpStatus.PAYLOAD_TOO_LARGE;
        message = 'The uploaded file exceeds the 25 MB size limit.';
      } else {
        status = HttpStatus.BAD_REQUEST;
        message = multerErr.message || 'File upload error occurred.';
      }
    } else if (
      (exception as any)?.name === 'PrismaClientKnownRequestError' ||
      (exception as any)?.code?.startsWith?.('P')
    ) {
      const prismaErr = exception as any;
      recordDatabaseFailure(request, prismaErr.code);
      if (prismaErr.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        const target = Array.isArray(prismaErr.meta?.target)
          ? prismaErr.meta.target.join(', ')
          : prismaErr.meta?.target || 'field';
        message = `An entry with this ${target} already exists. Please provide unique information.`;
      } else if (prismaErr.code === 'P2003') {
        status = HttpStatus.BAD_REQUEST;
        message =
          'Cannot complete this action because other active records depend on this item. Please reassign or update dependent records first.';
      } else if (prismaErr.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        message =
          'The requested item could not be found or has already been removed.';
      } else if (prismaErr.code === 'P2028') {
        message = 'An internal system error occurred.';
      } else {
        status = HttpStatus.BAD_REQUEST;
        message =
          'A database validation error occurred while processing this request.';
      }
    } else {
      // Unhandled runtime exception
      message = 'An internal system error occurred. Please contact technical support if this continues.';
    }

    const path = request.url.split('?')[0];
    const confidential = /^\/api\/(?:public\/documents|commercial-documents|document-templates|proposals|quotations|billing|payments|payments-ops|public\/payments|support|public\/support|notifications|notification-admin)(?:\/|$)/i.test(path);
    const privateTraining = /^\/api\/training\/batches\/[^/]+\/enrollments\/[^/]+\/(?:commercial|stipends?|stipend-policy)(?:\/|$)/i.test(path);
    const correlationId = requestCorrelationId(request);
    if (confidential || privateTraining) {
      response.set({ 'Cache-Control': 'no-store, private', 'X-Correlation-Id': correlationId });
      if ((exception as any)?.code === 'P2002') {
        message = 'A duplicate entry conflict occurred.';
      } else if (status >= 500 && !databaseUnavailable) {
        message = `An internal error occurred while processing the request. Reference: ${correlationId}`;
      } else {
        message = redactSensitiveText(message);
      }
      errors = errors.map((e: any) => (typeof e === 'string' ? redactSensitiveText(e) : e));
    }
    if (/^\/api\/public\/(?:documents|payments|support)(?:\/|$)/i.test(path)) {
      response.set({
        'Cache-Control': 'no-store, private',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
        'X-Content-Type-Options': 'nosniff',
      });
    }


    const payload: ApiResponse = {
      success: false,
      message,
      errors: errors.length > 0 ? errors : undefined,
    };

    response.status(status).json(payload);
  }
}
