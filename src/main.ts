import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe, Logger, ConsoleLogger, type INestApplication } from '@nestjs/common';
import type { Express } from 'express';
import { trustedProxyAddresses } from './common/config/trusted-proxy.config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { configureHttpSecurity, httpSecurityOptions } from './common/config/http-security.config';
import { loadProductionCredentials } from './common/config/production-credentials.config';
import { integerSetting, validateProductionRuntime } from './common/config/production-runtime.config';
import { configureDrainGate, installShutdownSignals } from './common/config/graceful-shutdown.config';
import { startOperationalMetrics } from './common/config/operational-metrics.config';
import { requestLogging } from './common/config/request-logging.config';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { canUseDevelopmentOtp } from './modules/auth/utils/development-otp.util';

class AppLogger extends ConsoleLogger {
  log(message: any, ...optionalParams: any[]) {
    const context = optionalParams[optionalParams.length - 1] || this.context;
    // Only display bootstrap banner logs; suppress Nest's verbose internal route mappings and module initialization
    if (context === 'Bootstrap') {
      super.log(message, ...optionalParams);
    }
  }

  debug() {
    // Suppress debug logs
  }

  verbose() {
    // Suppress verbose logs
  }
}

function registerSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Slash Infotech CRM API')
    .setDescription(
      'Enterprise Production CRM Backend — OTP Authentication, RBAC, Lead & Project Management',
    )
    .setVersion('1.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'Authorization',
        description: 'Enter your Bearer access token',
        in: 'header',
      },
      'JWT-auth',
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);
}

async function bootstrap() {
  const production = process.env.NODE_ENV === 'production';
  if (production) loadProductionCredentials(process.env);
  const runtime = production ? validateProductionRuntime(process.env) : undefined;
  const { AppModule } = await import('./app.module.js');
  const security = httpSecurityOptions(process.env);
  const proxies = trustedProxyAddresses(process.env.SLASH_TRUSTED_PROXIES);
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    logger: new AppLogger(),
    abortOnError: false,
  });

  const express: Express = app.getHttpAdapter().getInstance();
  express.set('trust proxy', proxies);
  app.use(requestLogging);
  configureHttpSecurity(app, security.cors);

  // Global routing prefix (configured as /api without /v1 per preference)
  app.setGlobalPrefix('api');

  // Global input validation according to CRM architecture specification
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  // Centralized response format and exception handling
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());

  const readiness = configureDrainGate(app);
  if (security.swaggerEnabled) registerSwagger(app);

  const host = runtime?.host ?? (process.env.HOST || '127.0.0.1');
  const port = runtime?.port ?? integerSetting(process.env, 'PORT', 5000, 1, 65535);
  await app.listen(port, host);
  installShutdownSignals(app, readiness, runtime?.shutdownMs ?? 80_000);
  if (production) startOperationalMetrics();

  const address = host.includes(':') ? '[' + host + ']' : host;
  const origin = 'http://' + address + ':' + port;
  logger.log('Slash Infotech CRM API listening at ' + origin + '/api');
  if (security.swaggerEnabled) logger.log('Swagger Docs: ' + origin + '/api/docs');
  if (canUseDevelopmentOtp(app.get(ConfigService))) {
    logger.warn('Common development OTP mode is active (DEV_DEFAULT_OTP_ENABLED=true). Email OTP delivery is disabled.');
  }
}

void bootstrap().catch(error => {
  const message = error instanceof Error && /^(Missing|Invalid|Production|An absolute|The production)\b/.test(error.message)
    ? error.message : 'Application initialization failed.';
  new Logger('Bootstrap').error(message);
  process.exit(1);
});
