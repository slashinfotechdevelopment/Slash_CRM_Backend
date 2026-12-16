import request from 'supertest';
import type { LeadRegressionContext } from './context';

export function registerActivities(get: () => LeadRegressionContext) {
  describe('Phase 7.2: Assignment, Activities & Follow-ups', () => {
    let app: LeadRegressionContext['app'];
    let adminToken: LeadRegressionContext['adminToken'];
    let salesToken: LeadRegressionContext['salesToken'];
    let salesUserId: LeadRegressionContext['salesUserId'];
    let createdLeadIds: LeadRegressionContext['createdLeadIds'];
    beforeAll(() => {
      ({ app, adminToken, salesToken, salesUserId, createdLeadIds } = get());
    });

    let targetLeadId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          leadName: 'Lifecycle Test Lead',
          phone: '9876000301',
        })
        .expect(201);
      targetLeadId = res.body.data.id;
      createdLeadIds.push(targetLeadId);
    });

    it('should assign lead to sales rep via POST /api/leads/:id/assign', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/leads/${targetLeadId}/assign`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          assignedToId: salesUserId,
          note: 'Assigned to senior sales consultant',
        })
        .expect(200);

      expect(res.body.data.assignedToId).toBe(salesUserId);
      expect(res.body.data.assignedTo.name).toBeTruthy();
    });

    it('should log a manual call activity and record timeline entry', async () => {
      await request(app.getHttpServer())
        .post(`/api/leads/${targetLeadId}/activities`)
        .set('Authorization', `Bearer ${salesToken}`)
        .send({
          type: 'CALL',
          title: 'Introductory Discovery Call',
          description: 'Spoke with CTO for 25 minutes. Deep dive scheduled.',
        })
        .expect(201);

      const timelineRes = await request(app.getHttpServer())
        .get(`/api/leads/${targetLeadId}/timeline`)
        .set('Authorization', `Bearer ${salesToken}`)
        .expect(200);

      expect(timelineRes.body.data.activities.length).toBeGreaterThanOrEqual(2);
      const callAct = timelineRes.body.data.activities.find((a: any) => a.type === 'CALL');
      expect(callAct).toBeDefined();
      expect(callAct.title).toBe('Introductory Discovery Call');
    });

    it('should schedule and complete a follow-up reminder', async () => {
      const scheduledDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const createRes = await request(app.getHttpServer())
        .post(`/api/leads/${targetLeadId}/follow-ups`)
        .set('Authorization', `Bearer ${salesToken}`)
        .send({
          scheduledAt: scheduledDate,
          note: 'Send proposal deck and pricing sheet',
        })
        .expect(201);

      const followUpId = createRes.body.data.id;
      expect(createRes.body.data.status).toBe('PENDING');

      // Complete follow-up
      const completeRes = await request(app.getHttpServer())
        .put(`/api/leads/follow-ups/${followUpId}`)
        .set('Authorization', `Bearer ${salesToken}`)
        .send({
          status: 'COMPLETED',
          note: 'Proposal sent via email',
        })
        .expect(200);

      expect(completeRes.body.data.status).toBe('COMPLETED');
    });
  });
}
