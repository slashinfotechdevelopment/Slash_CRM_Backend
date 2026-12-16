import request from 'supertest';
import type { LeadRegressionContext } from './context';
import { createConversionSelection } from './selection';

export function registerPipeline(get: () => LeadRegressionContext) {
  describe('Phase 7.4: Pipeline, Qualification, Conversion & Metrics', () => {
    let app: LeadRegressionContext['app'];
    let prisma: LeadRegressionContext['prisma'];
    let superAdminToken: LeadRegressionContext['superAdminToken'];
    let adminToken: LeadRegressionContext['adminToken'];
    let superAdminUserId: LeadRegressionContext['superAdminUserId'];
    let createdLeadIds: LeadRegressionContext['createdLeadIds'];
    beforeAll(() => {
      ({ app, prisma, superAdminToken, adminToken, superAdminUserId, createdLeadIds } = get());
    });

    let conversionLeadId: string;
    let selection: Awaited<ReturnType<typeof createConversionSelection>>;
    let dealId: string | undefined;

    beforeAll(async () => {
      selection = await createConversionSelection(prisma, superAdminUserId);
      const res = await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          leadName: 'Conversion Candidate',
          phone: '9876000701',
          estimatedValue: 500000.0,
        })
        .expect(201);
      conversionLeadId = res.body.data.id;
      createdLeadIds.push(conversionLeadId);
    });

    it('should qualify lead via POST /api/leads/:id/qualify', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/leads/${conversionLeadId}/qualify`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          qualificationStatus: 'QUALIFIED',
          note: 'Passed technical and budget qualification',
        })
        .expect(200);

      expect(res.body.data.qualificationStatus).toBe('QUALIFIED');
      expect(res.body.data.status).toBe('QUALIFIED');
    });

    const payload = () => ({
      clientId: selection.client.id,
      deal: {
        title: 'Legacy regression draft',
        departmentId: selection.offering.departmentId,
        serviceOfferingId: selection.offering.id,
      },
    });

    afterAll(async () => {
      if (dealId) await prisma.deal.delete({ where: { id: dealId } });
      if (!selection) return;
      await prisma.client.delete({ where: { id: selection.client.id } });
    });

    it('converts a qualified Lead into a draft Deal for an existing Client', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/leads/${conversionLeadId}/convert`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(payload())
        .expect(200);

      dealId = res.body.data.dealId as string;
      expect(res.body.data).toMatchObject({
        status: 'CONVERTED', convertedById: superAdminUserId, clientId: selection.client.id,
      });
      expect(res.body.data.convertedAt).toBeDefined();
      expect(await prisma.deal.findUniqueOrThrow({ where: { id: dealId } }))
        .toMatchObject({ clientId: selection.client.id, sourceLeadId: conversionLeadId, status: 'DRAFT' });
    });

    it('rejects repeat business conversion with a conflict', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/leads/${conversionLeadId}/convert`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send(payload())
        .expect(409);

      expect(res.body.message).toContain('already has a business conversion');
      expect(await prisma.deal.count({ where: { sourceLeadId: conversionLeadId } })).toBe(1);
    });

    it('should retrieve dashboard metrics summary via GET /api/leads/metrics/summary', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/leads/metrics/summary')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body.data.totalActive).toBeGreaterThanOrEqual(1);
      expect(res.body.data.statusCounts.converted).toBeGreaterThanOrEqual(1);
    });

    it('should retrieve pipeline stages and counts via GET /api/leads/pipeline/stages', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/leads/pipeline/stages')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(6); // 6 default stages
    });

    it('should export leads to CSV via GET /api/leads/export', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/leads/export')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(res.header['content-type']).toContain('text/csv');
      expect(res.text).toContain('Lead Code,Lead Date,Lead Name,Phone');
    });
  });
}
