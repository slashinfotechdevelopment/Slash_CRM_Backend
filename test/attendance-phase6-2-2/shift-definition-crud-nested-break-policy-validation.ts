import request from 'supertest';

import type { Fixture } from './fixture';

export function registerShiftDefinitionCrudNestedBreakPolicyValidation(fixture: Fixture) {
  describe('1. Shift Definition CRUD & Nested Break Policy Validation', () => {
    it('1.1 should reject shift creation when non-overnight startTime is after endTime (400)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          code: 'E2E_GEN_SHIFT',
          name: 'General Day Shift',
          startTime: '18:00',
          endTime: '09:00',
          isOvernight: false,
          breakPolicy: {
            paidAllowanceMinutes: 60,
            breakTypes: [{ code: 'LUNCH', maxDurationMinutes: 60 }],
          },
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/startTime must be earlier than endTime/i);
    });

    it('1.2 should reject shift creation when halfDayThreshold >= fullDayThreshold (400)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          code: 'E2E_GEN_SHIFT',
          name: 'General Day Shift',
          startTime: '09:00',
          endTime: '18:00',
          halfDayThresholdMinutes: 500,
          fullDayThresholdMinutes: 480,
          breakPolicy: {
            paidAllowanceMinutes: 60,
            breakTypes: [{ code: 'LUNCH', maxDurationMinutes: 60 }],
          },
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/halfDayThresholdMinutes must be strictly less than fullDayThresholdMinutes/i);
    });

    it('1.3 should reject shift creation when break policy contains invalid break types (400)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          code: 'E2E_GEN_SHIFT',
          name: 'General Day Shift',
          startTime: '09:00',
          endTime: '18:00',
          breakPolicy: {
            paidAllowanceMinutes: 60,
            breakTypes: [{ code: '', maxDurationMinutes: -10 }],
          },
        });

      expect(res.status).toBe(400);
    });

    it('1.4 should successfully create a valid shift definition with nested break policy (201)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          code: 'E2E_GEN_SHIFT',
          name: 'General Day Shift (9 AM - 6 PM)',
          startTime: '09:00',
          endTime: '18:00',
          isOvernight: false,
          gracePeriodMinutes: 15,
          halfDayThresholdMinutes: 240,
          fullDayThresholdMinutes: 480,
          overtimeThresholdMinutes: 540,
          allowMultipleSessions: true,
          autoCloseGraceMinutes: 30,
          breakPolicy: {
            paidAllowanceMinutes: 60,
            breakTypes: [
              { code: 'LUNCH', name: 'Lunch Break', maxDurationMinutes: 60, isPaid: true },
              { code: 'TEA', name: 'Tea Break', maxDurationMinutes: 15, isPaid: true },
            ],
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.code).toBe('E2E_GEN_SHIFT');
      expect(res.body.data.breakPolicy).toBeDefined();
      expect(res.body.data.breakPolicy.paidAllowanceMinutes).toBe(60);
      expect(res.body.data.breakPolicy.breakTypes.length).toBe(2);

      fixture.createdShiftId = res.body.data.id;
    });

    it('1.5 should reject duplicate shift code with 409 Conflict', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          code: 'E2E_GEN_SHIFT',
          name: 'Duplicate General Shift',
          startTime: '09:00',
          endTime: '18:00',
          breakPolicy: {
            paidAllowanceMinutes: 60,
            breakTypes: [{ code: 'LUNCH', maxDurationMinutes: 60 }],
          },
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already exists/i);
    });

    it('1.6 should create an overnight shift definition where startTime > endTime and isOvernight: true (201)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post('/api/attendance/shifts')
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          code: 'E2E_NIGHT_SHIFT',
          name: 'Night Shift (10 PM - 6 AM)',
          startTime: '22:00',
          endTime: '06:00',
          isOvernight: true,
          breakPolicy: {
            paidAllowanceMinutes: 45,
            breakTypes: [{ code: 'NIGHT_MEAL', maxDurationMinutes: 45 }],
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.isOvernight).toBe(true);
      fixture.secondaryShiftId = res.body.data.id;
    });

    it('1.7 should retrieve shift definitions list with search and pagination (200)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get('/api/attendance/shifts?search=E2E_GEN_SHIFT')
        .set('Authorization', `Bearer ${fixture.employeeToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.items).toBeDefined();
      expect(res.body.data.items.length).toBe(1);
      expect(res.body.data.items[0].code).toBe('E2E_GEN_SHIFT');
      expect(res.body.data.items[0].breakPolicy).toBeDefined();
    });

    it('1.8 should get shift definition by ID (200)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .get(`/api/attendance/shifts/${fixture.createdShiftId}`)
        .set('Authorization', `Bearer ${fixture.employeeToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(fixture.createdShiftId);
      expect(res.body.data.breakPolicy.breakTypes.length).toBe(2);
    });

    it('1.9 should update shift definition details (200)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .patch(`/api/attendance/shifts/${fixture.createdShiftId}`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .send({
          name: 'Updated General Day Shift',
          gracePeriodMinutes: 20,
        });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Updated General Day Shift');
      expect(res.body.data.gracePeriodMinutes).toBe(20);
    });
  });
}
