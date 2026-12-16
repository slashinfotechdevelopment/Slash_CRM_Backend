import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { TransformInterceptor } from '../../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../../src/database/prisma.service';
import { serveBrowserBuild } from './phase88-browser-server';

const { clearMail, waitForMail } = require('./mail.cjs') as {
  clearMail: () => void; waitForMail: (address: string) => Promise<Array<{ text: string }>>;
};

export async function withSettingsBrowser(phase: '91' | '92' | '9c' | '101' | '102' | '111' | '112' | '12', check: (fixture: {
  page: any; db: PrismaService; origin: string; api: ReturnType<typeof request>; accessToken: string;
}) => Promise<void>, accountCode?: string) {
  const phasePattern = phase === '91' ? '9[12]' : phase;
  const kind = phase === '9c' || phase === '101' || phase === '102' || phase === '111' || phase === '112' || phase === '12' ? 'upgrade' : 'fresh';
  assert.match(process.env.DB_NAME ?? '', new RegExp('^slash_legacy_test_phase' + phasePattern + '_' + kind + '_[a-f0-9]{10}$'));
  const build = process.env.SLASH_PHASE88_WEB_BUILD;
  assert.ok(build, 'Provide the staged frontend build.');
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication({ logger: false });
  let browser: { close(): Promise<void> } | undefined;
  let web: Awaited<ReturnType<typeof serveBrowserBuild>> | undefined;
  try {
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.listen(0, '127.0.0.1');
    const db = app.get(PrismaService);
    const principal = await db.user.findFirstOrThrow({
      where: { ...(accountCode ? { userCode: accountCode, userType: { code: 'EMPLOYEE' } } : { userType: { code: 'SUPER_ADMIN' } }),
        status: 'ACTIVE', emailVerifiedAt: { not: null } }, select: { email: true },
    });
    clearMail();
    const api = request(app.getHttpServer());
    await api.post('/api/auth/send-otp').send({ email: principal.email }).expect(200);
    const code = (await waitForMail(principal.email))[0]?.text.match(/\b[1-9]\d{5}\b/)?.[0];
    assert.ok(code);
    const login = (await api.post('/api/auth/verify-otp').send({ email: principal.email, otp: code }).expect(200)).body.data;
    assert.equal(typeof login.accessToken, 'string');
    web = await serveBrowserBuild(build, await app.getUrl());
    const chrome = await puppeteer.launch({
      headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    });
    browser = chrome;
    const context = await chrome.createBrowserContext();
    const page = await context.newPage();
    const origin = web.origin;
    try {
      await page.setRequestInterception(true);
      page.on('request', (request: { url(): string; continue(): Promise<void>; abort(): Promise<void> }) => {
        const url = new URL(request.url());
        void (url.origin === origin || url.protocol === 'data:' || url.protocol === 'blob:' ? request.continue() : request.abort());
      });
      await page.evaluateOnNewDocument((access: string, refresh: string) => {
        localStorage.setItem('slash_crm_access_token', access);
        localStorage.setItem('slash_crm_refresh_token', refresh);
      }, login.accessToken, login.refreshToken);
      await check({ page, db, origin, api, accessToken: login.accessToken });
    } finally { await context.close(); }
  } finally {
    await browser?.close();
    await web?.close();
    await app.close();
  }
}
