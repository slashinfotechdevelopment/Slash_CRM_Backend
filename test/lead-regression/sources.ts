import request from 'supertest';
import type { LeadRegressionContext } from './context';

export function registerSources(get: () => LeadRegressionContext) {
  describe('Phase 7.3: Lead Sources & Import', () => {
    let app: LeadRegressionContext['app'];
    let prisma: LeadRegressionContext['prisma'];
    let adminToken: LeadRegressionContext['adminToken'];
    let createdLeadIds: LeadRegressionContext['createdLeadIds'];
    beforeAll(() => {
      ({ app, prisma, adminToken, createdLeadIds } = get());
    });

    it('should accept public website inquiry without auth and enter unassigned queue', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/leads/public/inquire')
        .send({
          name: 'Pooja Bhatt',
          phone: '9876000401',
          email: 'pooja.bhatt@example.com',
          course: 'Full Stack Engineering',
          location: 'Pune',
          message: 'Interested in weekend batches',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.inquiryReceived).toBe(true);

      // Verify in DB that it is unassigned and source = WEBSITE
      const lead = await prisma.lead.findFirst({
        where: { normalizedPhone: '+919876000401' },
      });
      expect(lead).toBeDefined();
      expect(lead!.source).toBe('WEBSITE');
      expect(lead!.assignedToId).toBeNull(); // Unassigned queue
      createdLeadIds.push(lead!.id);
    });

    it('should perform dry-run spreadsheet import and preview rows without persisting', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/leads/import')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dryRun: true,
          rows: [
            {
              date: '2026-11-01',
              name: 'Import Person 1',
              contact: '9876000501',
              course: 'DevOps',
              feedback1: 'High potential',
            },
            {
              date: '2026-11-02',
              name: 'Import Person 2',
              contact: '9876000502',
              course: 'Data Science',
              feedback1: 'Requested brochure',
            },
          ],
        })
        .expect(201);

      expect(res.body.data.dryRun).toBe(true);
      expect(res.body.data.validCount).toBe(2);
      expect(res.body.data.errorCount).toBe(0);

      // Verify neither was created in database during dryRun
      const count = await prisma.lead.count({
        where: { normalizedPhone: { in: ['+919876000501', '+919876000502'] } },
      });
      expect(count).toBe(0);
    });

    it('should batch-import rows, preserve feedback fields, and report row-level errors', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/leads/import')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dryRun: false,
          rows: [
            {
              date: '2026-11-01',
              name: 'Import Actual 1',
              contact: '9876000601',
              course: 'DevOps',
              feedback1: 'Wants cloud certification',
              feedback2: 'Has 3 years experience',
              feedback3: 'Starting next month',
            },
            {
              date: '2026-11-02',
              name: 'Invalid Phone Row',
              contact: '12345', // Invalid
            },
          ],
        })
        .expect(201);

      expect(res.body.data.importedCount).toBe(1);
      expect(res.body.data.failedCount).toBe(1);

      const created = await prisma.lead.findFirst({
        where: { normalizedPhone: '+919876000601' },
      });
      expect(created).toBeDefined();
      expect(created!.feedback1).toBe('Wants cloud certification');
      expect(created!.feedback2).toBe('Has 3 years experience');
      expect(created!.feedback3).toBe('Starting next month');
      createdLeadIds.push(created!.id);
    });
  });
}
