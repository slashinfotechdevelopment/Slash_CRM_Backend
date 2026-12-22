import { Controller, Get, INestApplication, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { configureHttpSecurity, httpSecurityOptions } from './http-security.config';

@Controller('auth')
class FixtureController {
  @Get()
  public read() {
    return 'ok';
  }

  @Post()
  public create() {
    return 'ok';
  }
}

@Module({ controllers: [FixtureController] })
class FixtureModule {}

describe('HTTP security', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await NestFactory.create(FixtureModule, { logger: false });
    const { cors } = httpSecurityOptions({
      NODE_ENV: 'development',
      SLASH_CORS_TRUSTED_ORIGINS: ' http://LOCALHOST:5173/ , http://127.0.0.1:5173, http://192.168.0.28:5173, http://192.168.0.30:5173, https://ui.example.invalid:443 ',
    });
    configureHttpSecurity(app, cors);
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => app?.close());

  it.each([
    'http://localhost:5173', 'http://127.0.0.1:5173', 'http://192.168.0.28:5173',
    'http://192.168.0.30:5173', 'https://ui.example.invalid',
  ])(
    'returns a preflight for the configured origin %s without cookies',
    async (origin) => {
      const response = await request(app.getHttpServer()).options('/api/auth')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'authorization,content-type')
        .expect(204)
        .expect('Access-Control-Allow-Origin', origin)
        .expect('Access-Control-Allow-Headers', /Authorization/)
        .expect('Access-Control-Allow-Methods', /POST/)
        .expect('Vary', /Origin/);

      expect(response.headers['access-control-allow-credentials']).toBeUndefined();
    },
  );

  it.each([
    'http://localhost:5174', 'https://sub.ui.example.invalid', 'https://ui.example.invalid/elsewhere',
    'http://192.168.0.31:5173', 'http://192.168.0.30:5174', 'http://localhost:5173/', 'null',
  ])('omits CORS headers for an untrusted or malformed origin %s', async (origin) => {
    const server = request(app.getHttpServer());
    const response = await server.get('/api/auth').set('Origin', origin).expect(200).expect('Vary', /Origin/);
    const preflight = await server.options('/api/auth').set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('serves requests without Origin and disables caching on auth responses', async () => {
    const response = await request(app.getHttpServer()).get('/api/auth')
      .expect(200)
      .expect('Cache-Control', 'no-store, private')
      .expect('X-Content-Type-Options', 'nosniff')
      .expect('Referrer-Policy', 'no-referrer');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it.each([
    '*', 'null', 'https://ui..example.invalid', 'https://ui.example.invalid/path',
    'https://user@ui.example.invalid', 'https://ui.example.invalid?', 'https://ui.example.invalid:0',
    'https://ui.example.invalid:65536', 'https://ui.example.invalid,', 'http://localhost:5173',
  ])('rejects invalid production origin configuration %s', (entry) => {
    expect(() => httpSecurityOptions({
      NODE_ENV: 'production', SLASH_CORS_TRUSTED_ORIGINS: entry,
    })).toThrow('Invalid SLASH_CORS_TRUSTED_ORIGINS entry');
  });

  it('defaults production to same-origin and requires Swagger opt-in', () => {
    const options = httpSecurityOptions({ NODE_ENV: 'production' });
    const check = jest.fn();
    if (typeof options.cors.origin !== 'function') throw new Error('Expected an origin callback');
    options.cors.origin('http://localhost:5173', check);

    expect(check).toHaveBeenCalledWith(null, false);
    expect(options.swaggerEnabled).toBe(false);
    expect(httpSecurityOptions({ NODE_ENV: 'production', SLASH_API_DOCS_ENABLED: 'true' }).swaggerEnabled).toBe(true);
    expect(httpSecurityOptions({ NODE_ENV: 'development', SLASH_API_DOCS_ENABLED: 'false' }).swaggerEnabled).toBe(false);
    expect(() => httpSecurityOptions({ SLASH_API_DOCS_ENABLED: 'maybe' })).toThrow('SLASH_API_DOCS_ENABLED');
  });
});
