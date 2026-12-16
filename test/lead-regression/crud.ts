import request from 'supertest';
import type { LeadRegressionContext } from './context';

export function registerCrud(get: () => LeadRegressionContext) {
  describe('Phase 7.1: Core CRUD & Validation', () => {
    let app: LeadRegressionContext['app'];
    let adminToken: LeadRegressionContext['adminToken'];
    let createdLeadIds: LeadRegressionContext['createdLeadIds'];
    beforeAll(() => {
      ({ app, adminToken, createdLeadIds } = get());
    });

    const testPhone = '9876000001';
    let lead1Id: string;
    let lead1Code: string;

    it('should create lead with normalized phone, leadDate, and independent feedback fields', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          leadDate: '2026-11-10T10:00:00.000Z',
          leadName: 'Amitabh Sen',
          phone: '+91 98760 00001',
          alternatePhone: '09876000002',
          email: 'amitabh.sen@example.com',
          companyName: 'Sen Infotech',
          interestedCourse: 'Executive AI Masterclass',
          location: 'Kolkata',
          estimatedValue: 250000.0,
          feedback1: 'Interested in on-premise training',
          feedback2: 'Needs approval from VP of Engineering',
          feedback3: 'Decision expected within two weeks',
          priority: 'HIGH',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.leadCode).toMatch(/^LEAD\d{3,}$/);
      expect(res.body.data.leadName).toBe('Amitabh Sen');
      expect(res.body.data.normalizedPhone).toBe('+919876000001');
      expect(res.body.data.feedback1).toBe('Interested in on-premise training');
      expect(res.body.data.feedback2).toBe('Needs approval from VP of Engineering');
      expect(res.body.data.feedback3).toBe('Decision expected within two weeks');
      expect(res.body.data.status).toBe('NEW');
      expect(res.body.data.qualificationStatus).toBe('PENDING');

      lead1Id = res.body.data.id;
      lead1Code = res.body.data.leadCode;
      createdLeadIds.push(lead1Id);
    });

    it('should reject creation when required leadName is missing (400)', async () => {
      await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ phone: '9876000005' })
        .expect(400);
    });

    it('should reject creation when phone is missing (400)', async () => {
      await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ leadName: 'Incomplete Lead' })
        .expect(400);
    });

    it('should reject invalid phone format (400)', async () => {
      await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          leadName: 'Invalid Phone Lead',
          phone: '12345',
        })
        .expect(400);
    });

    it('should reject duplicate active phone number (409 Conflict)', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          leadName: 'Duplicate Person',
          phone: '+919876000001',
        })
        .expect(409);

      expect(res.body.message).toContain('already exists');
    });

    it('should reject duplicate phone entered with different domestic formatting (098760-00001) (409)', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          leadName: 'Duplicate With Domestic Trunk',
          phone: '098760-00001',
        })
        .expect(409);

      expect(res.body.message).toContain('already exists');
    });

    it('should handle concurrency: parallel creation with same phone results in exactly 1 success and 1 conflict', async () => {
      const uniquePhone = `987${Date.now().toString().slice(-7)}`;
      const [res1, res2] = await Promise.all([
        request(app.getHttpServer())
          .post('/api/leads')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ leadName: 'Parallel Lead 1', phone: uniquePhone }),
        request(app.getHttpServer())
          .post('/api/leads')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ leadName: 'Parallel Lead 2', phone: uniquePhone }),
      ]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([201, 409]);

      const successBody = res1.status === 201 ? res1.body : res2.body;
      createdLeadIds.push(successBody.data.id);
    });

    it('should handle code generation concurrency: multiple parallel creates receive unique sequential codes', async () => {
      const requests = Array.from({ length: 5 }, (_, i) =>
        request(app.getHttpServer())
          .post('/api/leads')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            leadName: `Concurrent Lead ${i}`,
            phone: `987600010${i}`,
          }),
      );

      const responses = await Promise.all(requests);
      responses.forEach((res) => expect(res.status).toBe(201));

      const codes = responses.map((r) => r.body.data.leadCode);
      const uniqueCodes = new Set(codes);
      expect(uniqueCodes.size).toBe(5);

      responses.forEach((r) => createdLeadIds.push(r.body.data.id));
    });

    it('should retrieve single lead by ID via /api/leads/:id', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/leads/${lead1Id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body.data.id).toBe(lead1Id);
      expect(res.body.data.leadCode).toBe(lead1Code);
      expect(res.body.data.feedback1).toBe('Interested in on-premise training');
    });

    it('should update lead fields and protect immutable fields (leadCode, createdById)', async () => {
      // 1. Injection attempt of system fields must be rejected with 400 Bad Request
      const tamperRes = await request(app.getHttpServer())
        .put(`/api/leads/${lead1Id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          leadName: 'Amitabh Sen - Updated',
          leadCode: 'HACKED001',
          createdById: 'hacked_user_id',
        })
        .expect(400);

      expect(JSON.stringify(tamperRes.body)).toContain('property leadCode should not exist');

      // 2. Legitimate update succeeds with 200 OK
      const res = await request(app.getHttpServer())
        .put(`/api/leads/${lead1Id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          leadName: 'Amitabh Sen - Updated',
          feedback3: 'Executive committee agreed on budget',
          estimatedValue: 300000.0,
        })
        .expect(200);

      expect(res.body.data.leadName).toBe('Amitabh Sen - Updated');
      expect(res.body.data.feedback3).toBe('Executive committee agreed on budget');
      expect(res.body.data.leadCode).toBe(lead1Code); // Unchanged
    });

    it('should soft-delete lead via DELETE /api/leads/:id and exclude from list', async () => {
      await request(app.getHttpServer())
        .delete(`/api/leads/${lead1Id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      // Verify excluded from ordinary list
      const listRes = await request(app.getHttpServer())
        .get('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const found = listRes.body.data.items.some((l: any) => l.id === lead1Id);
      expect(found).toBe(false);
    });

    it('should allow creating a new active lead with the same phone once previous is soft-deleted', async () => {
      // Soft-deleted lead holds testPhone. A new active lead can now register it!
      const res = await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          leadName: 'New Replacement Lead',
          phone: testPhone,
        })
        .expect(201);

      expect(res.body.data.normalizedPhone).toBe('+919876000001');
      createdLeadIds.push(res.body.data.id);
    });

    it('should BLOCK restoring the soft-deleted lead when an active duplicate now exists (409)', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/leads/${lead1Id}/restore`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);

      expect(res.body.message).toContain('already exists with normalized phone');
    });
  });
}
