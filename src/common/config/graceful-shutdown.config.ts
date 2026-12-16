import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import { HealthReadinessService } from '../../health/health-readiness.service';
import { OtpDispatchService } from '../../modules/auth/services/otp-dispatch.service';
import { BillingSchedulesService } from '../../modules/billing/services/billing-schedules.service';
import { NotificationWorkerService } from '../../modules/notifications/services/notification-worker.service';

export function configureDrainGate(app: INestApplication) {
  const readiness = app.get(HealthReadinessService);
  app.use((_request: Request, response: Response, next: NextFunction) => {
    if (!readiness.unavailable) return next();
    response.setHeader('Connection', 'close');
    response.setHeader('Cache-Control', 'no-store');
    response.status(503).json({ success: false, message: 'Service unavailable.' });
  });
  return readiness;
}

export function installShutdownSignals(app: INestApplication, readiness: HealthReadinessService, graceMs: number) {
  const server: Server = app.getHttpServer();
  const workers = [app.get(OtpDispatchService), app.get(NotificationWorkerService), app.get(BillingSchedulesService)];
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    readiness.beginDrain();
    const deadline = setTimeout(() => {
      console.error(JSON.stringify({ severity: 'error', event: 'shutdown_deadline' }));
      server.closeAllConnections();
      process.exit(1);
    }, graceMs);
    const httpDrained = new Promise<void>(resolve => { server.close(() => resolve()); });
    void Promise.all([httpDrained, ...workers.map(worker => worker.stopAcquiring())])
      .then(() => app.close())
      .then(() => {
        clearTimeout(deadline);
        process.removeListener('SIGINT', stop);
        process.removeListener('SIGTERM', stop);
        console.log(JSON.stringify({ severity: 'info', event: 'shutdown_complete' }));
      })
      .catch(() => {
        console.error(JSON.stringify({ severity: 'error', event: 'shutdown_failed' }));
        process.exit(1);
      });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
