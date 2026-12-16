import type { INestApplication } from '@nestjs/common';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';

const originSyntax = /^(https?):\/\/(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::[0-9]{1,5})?\/?$/i;
const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function normalizeOrigin(value: string): URL | undefined {
  const match = originSyntax.exec(value);
  if (!match) return;

  try {
    const url = new URL(value);
    if (url.port === '0') return;
    if (!url.hostname.startsWith('[')) {
      if (url.hostname !== match[2].toLowerCase()) return;
      if (url.hostname.length > 253 || !url.hostname.split('.').every(label => dnsLabel.test(label))) return;
    }
    return url;
  } catch {
    return;
  }
}

function trustedOrigins(value: string | undefined, production: boolean): Set<string> {
  if (!value?.trim()) return new Set();

  return new Set(value.split(',').map((entry, index) => {
    const origin = normalizeOrigin(entry.trim());
    if (!origin || (production && origin.protocol !== 'https:')) {
      throw new Error('Invalid SLASH_CORS_TRUSTED_ORIGINS entry ' + (index + 1) +
        '. Use an exact HTTP(S) origin and use HTTPS in production.');
    }
    return origin.origin;
  }));
}

export function httpSecurityOptions(env: NodeJS.ProcessEnv): {
  cors: CorsOptions;
  swaggerEnabled: boolean;
} {
  const production = env.NODE_ENV === 'production';
  const allowed = trustedOrigins(env.SLASH_CORS_TRUSTED_ORIGINS, production);
  const docs = env.SLASH_API_DOCS_ENABLED;
  if (docs !== undefined && docs !== 'true' && docs !== 'false') {
    throw new Error('SLASH_API_DOCS_ENABLED must be true or false.');
  }

  return {
    cors: {
      origin: (value, callback) => {
        const origin = value && !value.endsWith('/') ? normalizeOrigin(value) : undefined;
        callback(null, origin !== undefined && allowed.has(origin.origin));
      },
      credentials: false,
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
    },
    swaggerEnabled: docs === undefined ? !production : docs === 'true',
  };
}

export function configureHttpSecurity(app: INestApplication, cors: CorsOptions) {
  app.use(helmet());
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.vary('Origin');
    next();
  });
  app.use('/api/auth', (_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store, private');
    next();
  });
  app.enableCors(cors);
}
