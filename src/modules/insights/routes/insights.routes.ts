import type { ThrottlerGenerateKeyFunction } from '@nestjs/throttler';
import type { Request } from 'express';
import { sectionKeys, type Section } from '../types/insight-contract.types';

const dashboardKey: ThrottlerGenerateKeyFunction = (context, tracker) => {
  const section = context.switchToHttp().getRequest<Request>().params.section;
  const key = typeof section === 'string' && sectionKeys.includes(section as Section) ? section : 'invalid';
  return 'dashboard:' + (tracker.startsWith('employee:') ? key : 'anonymous') + ':' + tracker;
};

export const dashboardSectionThrottle = { default: { limit: 40, ttl: 60_000, generateKey: dashboardKey } };

export const insightsRoutes = {
  prefix: "insights",
  sectionPath: "dashboard/:section",
  dashboardOptionsPath: "dashboard/:section/filters",
  preferencesPath: "preferences",
  resetPreferencesPath: "preferences/reset",
  targetsPath: "layouts/targets/:type",
  configurationPath: "layouts/:type/:id",
  savePath: "layouts/:type/:id",
  resetPath: "layouts/:type/:id/reset",
  previewPath: "layouts/preview/:employee",
  readPath: "reports/:key",
  reportOptionsPath: "reports/:key/filters/:filter",
  exportPath: "reports/:key/export/:format",
} as const;
