import { randomInt } from 'node:crypto';
import request from 'supertest';
import { createPhase83Fixture, freePlan } from './phase83-fixture';

const root = '/api/leads';
const phone = () => String(randomInt(9100000000, 9699999999));

describe('Lead writers during the classification expansion', () => {
  it('preserves legacy phone uniqueness while permitting upgraded writers and scopes', async () => {
    const f = await createPhase83Fixture();
    try {
      const indexes = await f.prisma.$queryRaw<{ name: string }[]>`
        SELECT DISTINCT INDEX_NAME name FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='leads' AND NON_UNIQUE=0
      `;
      // The normal development test runner can also run against a fully migrated database.
      const legacy = indexes.some(({ name }) => name === 'uq_active_lead_normalized_phone');
      expect(indexes.map(({ name }) => name)).toContain('uq_lead_phone_enquiry_scope');
      for (const code of ['create', 'view', 'update', 'import', 'delete', 'restore'])
        await f.grant(f.manager.id, 'leads.' + code);
      for (const code of ['deals.create', 'deals.view', 'deals.convert_lead', 'clients.create', 'clients.view'])
        await f.grant(f.manager.id, code);

      const item = await f.create();
      await f.api().patch(f.root + '/' + item.id + '/status').send({ status: 'ACTIVE' }).expect(200);
      const plans = f.root + '/' + item.id + '/plans';
      const plan = (await f.api().post(plans).send(freePlan).expect(201)).body.data;
      await f.api().patch(plans + '/' + plan.id + '/status').send({ status: 'ACTIVE' }).expect(200);
      const number = phone();
      const add = (n: string, fields = {}) => f.api().post(root).send({ leadName: 'Expansion test', phone: n, ...fields });
      const addFields = { serviceCategoryId: f.valid.categoryId, serviceOfferingId: item.id };
      const original = (await add(number).expect(201)).body.data;
      const path = root + '/' + original.id;
      await f.api().put(path).send(addFields).expect(200);
      await add(number, addFields).expect(409);
      const batch = [{ name: 'Legacy file during expansion', contact: number }];
      const preview = (await f.api().post(root + '/import').send({ rows: batch, dryRun: true }).expect(201)).body.data;
      expect(preview.validCount).toBe(legacy ? 0 : 1);
      const commit = (await f.api().post(root + '/import').send({ rows: batch }).expect(201)).body.data;
      expect(commit.importedCount).toBe(legacy ? 0 : 1);
      await f.api().post(path + '/status').send({ status: 'CONTACTED' }).expect(200);
      await f.api().post(path + '/qualify').send({ qualificationStatus: 'QUALIFIED' }).expect(200);
      const converted = (await f.api().post(path + '/convert').send({
        newClient: { type: 'INDIVIDUAL', displayName: 'Expansion Client', individualName: 'Expansion Client',
          departmentId: f.valid.departmentId },
        deal: { title: 'Expansion draft', departmentId: f.valid.departmentId, offeringPlanId: plan.id },
      }).expect(200)).body.data;
      expect(await f.prisma.deal.findUniqueOrThrow({ where: { id: converted.dealId } })).toMatchObject({
        sourceLeadId: original.id, clientId: converted.clientId, serviceOfferingId: item.id,
        offeringPlanId: plan.id, status: 'DRAFT',
      });
      const publicLead = await request(f.app.getHttpServer()).post(root + '/public/inquire')
        .send({ name: 'Legacy public payload', phone: phone() }).expect(201);
      expect(publicLead.body.success).toBe(true);
      await f.api().delete(path).expect(200);
      await f.api().post(path + '/restore').expect(200);
      expect((await f.api().get(path).expect(200)).body.data).toMatchObject({
        status: 'CONVERTED', businessType: 'INTERNSHIP', serviceOfferingId: item.id,
      });
    } finally {
      await f.app.close();
    }
  }, 30000);
});
