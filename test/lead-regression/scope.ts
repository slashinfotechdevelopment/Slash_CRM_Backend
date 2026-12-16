import request from 'supertest';
import type { LeadRegressionContext } from './context';

export function registerScope(get: () => LeadRegressionContext) {
  describe('Data Scope Isolation (SALES vs ADMIN vs CLIENT)', () => {
    let app: LeadRegressionContext['app'];
    let adminToken: LeadRegressionContext['adminToken'];
    let salesToken: LeadRegressionContext['salesToken'];
    let clientToken: LeadRegressionContext['clientToken'];
    let adminUserId: LeadRegressionContext['adminUserId'];
    let createdLeadIds: LeadRegressionContext['createdLeadIds'];
    beforeAll(() => {
      ({ app, adminToken, salesToken, clientToken, adminUserId, createdLeadIds } = get());
    });

    let salesLeadId: string;
    let adminLeadId: string;

    beforeAll(async () => {
      // Lead created by SALES rep
      const res1 = await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${salesToken}`)
        .send({
          leadName: 'Sales Rep Lead',
          phone: '9876000201',
        })
        .expect(201);
      salesLeadId = res1.body.data.id;
      createdLeadIds.push(salesLeadId);

      // Lead created by ADMIN and assigned to ADMIN
      const res2 = await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          leadName: 'Admin Private Lead',
          phone: '9876000202',
          assignedToId: adminUserId,
        })
        .expect(201);
      adminLeadId = res2.body.data.id;
      createdLeadIds.push(adminLeadId);
    });

    it('SALES user should only see leads created by or assigned to them (OWN scope)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/leads')
        .set('Authorization', `Bearer ${salesToken}`)
        .expect(200);

      const items = res.body.data.items;
      const seesOwn = items.some((l: any) => l.id === salesLeadId);
      const seesAdminLead = items.some((l: any) => l.id === adminLeadId);

      expect(seesOwn).toBe(true);
      expect(seesAdminLead).toBe(false);
    });

    it('ADMIN user should see all active leads across company (ALL scope)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const items = res.body.data.items;
      const seesSalesLead = items.some((l: any) => l.id === salesLeadId);
      const seesAdminLead = items.some((l: any) => l.id === adminLeadId);

      expect(seesSalesLead).toBe(true);
      expect(seesAdminLead).toBe(true);
    });

    it('rejects the retired CLIENT identity before checking Lead permissions', async () => {
      await request(app.getHttpServer())
        .get('/api/leads')
        .set('Authorization', `Bearer ${clientToken}`)
        .expect(401);
    });
  });
}
