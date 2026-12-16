import request from 'supertest';
import { catalogPermissions as p } from '../src/modules/catalog/services/catalog-access.service';
import { createPhase83Fixture, freePlan } from './phase83-fixture';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJdcAAAAASUVORK5CYII=',
  'base64',
);
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
const mediaRoute = (id: string) => '/api/catalog/offerings/' + id + '/media';
describe('Shared catalog media with isolated MySQL and storage', () => {
  let f: Awaited<ReturnType<typeof createPhase83Fixture>>;
  beforeAll(async () => { f = await createPhase83Fixture(); });
  beforeEach(() => f.setScan('CLEAN'));
  afterAll(async () => { await f?.app.close(); });

  function banner(route: string, filename = 'banner.png') {
    return f.api().post(route).query({ purpose: 'BANNER' }).attach('file', png, { filename, contentType: 'image/png' });
  }

  it('keeps files private until clean and protects owner, preview and download routes', async () => {
    const [{ id }, other] = await Promise.all([f.create(), f.create({ departmentId: f.other.id })]);
    const route = mediaRoute(id);
    f.setScan('PENDING');
    const uploaded = (await banner(route).expect(201)).body.data;
    expect(uploaded).toMatchObject({ scanStatus: 'PENDING', ready: false, isCurrent: false });
    expect(uploaded).not.toHaveProperty('storageKey');
    const content = route + '/' + uploaded.id + '/content';
    await f.api().get(content).expect(423);
    await request(f.app.getHttpServer()).get(content).expect(401);
    await f.api(f.stranger.token).get(content).expect(403);
    await f.api().get(mediaRoute(other.id) + '/' + uploaded.id + '/content').expect(404);
    await f.grant(f.scoped.id, p.view, 'DEPARTMENT');
    await f.grant(f.scoped.id, p.media, 'ALL');
    await f.api(f.scoped.token).post(route).query({ purpose: 'BANNER' }).attach('file', png, 'blocked.png').expect(403);
    f.setScan('CLEAN');
    const updated = await f.api().post(route + '/' + uploaded.id + '/rescan').expect(200);
    expect(updated.body.data).toMatchObject({ scanStatus: 'CLEAN', ready: true });
    const preview = await f.api().get(content).query({ preview: true }).expect(200)
      .expect('Content-Type', /image\/png/).expect('Cache-Control', 'private, no-store').expect('Content-Disposition', /^inline/);
    expect(preview.body).toEqual(png);
    await f.api().get(content).expect(200).expect('Content-Disposition', /^attachment/);
  });

  it('keeps the verified version until replacement clears, then preserves archived history and slot integrity', async () => {
    const { id } = await f.create();
    const route = mediaRoute(id);
    const outcomes = await Promise.all([banner(route, 'first.png'), banner(route, 'second.png')]);
    expect(outcomes.map(response => response.status).sort()).toEqual([201, 409]);
    const old = outcomes.find(response => response.status === 201)!.body.data;
    f.setScan('PENDING');
    const replacement = (await banner(route + '/' + old.id + '/replacement', 'new.png').expect(201)).body.data;
    expect(replacement.replacesId).toBe(old.id);
    await f.api().get(route + '/' + old.id + '/content').expect(200);
    await f.api().get(route + '/' + replacement.id + '/content').expect(423);
    f.setScan('CLEAN');
    await f.api().post(route + '/' + replacement.id + '/rescan').expect(200);
    await f.api().get(route + '/' + old.id + '/content').expect(404);
    await f.api(f.scoped.token).get(route).query({ historical: true }).expect(403);
    const archived = await f.api().get(route).query({ historical: true }).expect(200);
    expect(archived.body.data.items).toMatchObject([{ id: old.id, isCurrent: false, ready: true }]);
    await f.api().get(route + '/' + old.id + '/content').query({ historical: true }).expect(200);
    await f.api().post(route + '/' + old.id + '/restore').expect(409);
    await f.api().delete(route + '/' + replacement.id).expect(200);
    await f.api().post(route + '/' + old.id + '/restore').expect(200);
    await f.api().get(route + '/' + old.id + '/content').expect(200);
    await f.api().delete(f.root + '/' + id).expect(200);
    await f.api().get(route + '/' + old.id + '/content').expect(404);
    await f.api().get(route + '/' + old.id + '/content').query({ historical: true }).expect(200);
  });

  it('rejects wrong file contents and plan associations, and isolates infected files', async () => {
    const [one, two] = await Promise.all([f.create(), f.create()]);
    const plan = (await f.api().post(f.root + '/' + one.id + '/plans').send(freePlan).expect(201)).body.data;
    const nested = (id: string) => '/api/catalog/offerings/' + id + '/plans/' + plan.id + '/media';
    await f.api().get(nested(two.id)).expect(404);
    await banner(nested(one.id)).expect(400);
    const brochure = (route: string, bytes: Buffer) =>
      f.api().post(route).query({ purpose: 'BROCHURE' }).attach('file', bytes, { filename: 'introduction.pdf', contentType: 'application/pdf' });
    await brochure(nested(one.id), png).expect(400);
    f.setScan('INFECTED');
    const uploaded = await brochure(nested(one.id), pdf).expect(201);
    expect(uploaded.body.data).toMatchObject({ scanStatus: 'INFECTED', ready: false });
    await f.api().get(nested(one.id) + '/' + uploaded.body.data.id + '/content').expect(423);
  });
});
