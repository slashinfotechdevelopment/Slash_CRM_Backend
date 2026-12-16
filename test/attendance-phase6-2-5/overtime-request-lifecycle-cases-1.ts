import request from 'supertest';
import { OvertimeApprovalStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';
import type { OvertimeRequestLifecycleState } from './overtime-request-lifecycle-state';

export function registerOvertimeRequestLifecycleCases1(fixture: Fixture, scenario: OvertimeRequestLifecycleState) {
  it('1.1 should create a valid overtime request within the daily limit (201 Created)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-05-01',
        startTime: '2026-05-01T18:00:00.000Z',
        endTime: '2026-05-01T20:00:00.000Z', // 120 minutes <= 240 limit
        reason: 'Post-release deployment monitoring',
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.status).toBe(OvertimeApprovalStatus.PENDING);
    expect(res.body.data.approvedDurationMinutes).toBe(120);

    scenario.testOtId = res.body.data.id;
    fixture.createdOvertimeIds.push(scenario.testOtId);

    // Verify audit log creation
    const audit = await fixture.prisma.auditLog.findFirst({
      where: {
        entityType: 'AttendanceOvertimeRequest',
        entityId: scenario.testOtId,
        action: 'CREATE',
      },
    });
    expect(audit).toBeDefined();
  });

  it('1.2 should reject overtime request with invalid start/end order (startTime >= endTime) (400 Bad Request)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-05-02',
        startTime: '2026-05-02T20:00:00.000Z',
        endTime: '2026-05-02T18:00:00.000Z', // Inverted
        reason: 'Invalid interval test',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('startTime must be strictly before endTime');
  });

  it('1.3 should reject overtime exceeding the daily limit (300m > 240m) without override permission (400 Bad Request)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-05-03',
        startTime: '2026-05-03T18:00:00.000Z',
        endTime: '2026-05-03T23:00:00.000Z', // 5 hours = 300 minutes > 240
        reason: 'Excessive overtime without override permission',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('exceeds the daily limit of 240 minutes');
    expect(res.body.message).toContain('attendance.override_overtime_limit');
  });

  it('1.3b should reject overtime request when existing pending/approved requests plus new request exceed daily limit (120m + 150m = 270m > 240m) (400 Bad Request)', async () => {
    // testOtId from 1.1 already exists on 2026-05-01 for 120 minutes (18:00-20:00)
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-05-01',
        startTime: '2026-05-01T21:00:00.000Z',
        endTime: '2026-05-01T23:30:00.000Z', // 150 minutes, non-overlapping
        reason: 'Second overtime request on same day exceeding daily ceiling',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('exceeds the daily limit of 240 minutes');
  });

  it('1.4 should permit overtime exceeding limit for actor with explicit override permission (Super Admin) (201 Created)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.superAdminToken}`)
      .send({
        attendanceDate: '2026-05-04',
        startTime: '2026-05-04T18:00:00.000Z',
        endTime: '2026-05-04T23:00:00.000Z', // 300 minutes
        reason: 'Executive approved extended overtime',
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.approvedDurationMinutes).toBe(300);
    fixture.createdOvertimeIds.push(res.body.data.id);
  });

  it('1.5 should reject duplicate or overlapping overtime request for the same date and time (409 Conflict)', async () => {
    // Overlaps with testOtId (2026-05-01 18:00-20:00)
    const res = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({
        attendanceDate: '2026-05-01',
        startTime: '2026-05-01T19:00:00.000Z',
        endTime: '2026-05-01T21:00:00.000Z', // Overlaps 19:00-20:00
        reason: 'Conflicting overtime window',
      })
      .expect(409);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('overlapping');
  });

  it('1.6 should allow employee to list their own overtime requests (200 OK)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .get('/api/attendance/overtime/my-requests')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.items)).toBe(true);
    const found = res.body.data.items.find((item: any) => item.id === scenario.testOtId);
    expect(found).toBeDefined();
  });

  it('1.7 should forbid standard employee from viewing manager scoped requests (403 Forbidden)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .get('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .expect(403);

    expect(res.body.success).toBe(false);
  });

  it('1.8 should allow authorized manager to view scoped overtime requests (200 OK)', async () => {
    const res = await request(fixture.app.getHttpServer())
      .get('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.items)).toBe(true);
    const found = res.body.data.items.find((item: any) => item.id === scenario.testOtId);
    expect(found).toBeDefined();
  });

  it('1.8b should prevent manager from viewing overtime requests outside their authorized department data scope', async () => {
    // Create an overtime request by otherEmployee (who is not in manager's department)
    const otherOt = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.otherEmployeeToken}`)
      .send({
        attendanceDate: '2026-05-09',
        startTime: '2026-05-09T18:00:00.000Z',
        endTime: '2026-05-09T20:00:00.000Z',
        reason: 'Other employee overtime',
      })
      .expect(201);
    fixture.createdOvertimeIds.push(otherOt.body.data.id);

    // 1. Direct query with userId filter for otherEmployee must return 403 Forbidden
    const resFilter = await request(fixture.app.getHttpServer())
      .get(`/api/attendance/overtime?userId=${fixture.otherEmployeeId}`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .expect(403);
    expect(resFilter.body.message).toContain('not within your department');

    // 2. Unfiltered list by manager must NOT include otherEmployee's request
    const resList = await request(fixture.app.getHttpServer())
      .get('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .expect(200);
    const found = resList.body.data.items.find((item: any) => item.id === otherOt.body.data.id);
    expect(found).toBeUndefined();
  });

  it('1.9 should prevent self-approval of overtime requests (403 Forbidden)', async () => {
    // Create an overtime request by the manager themselves
    const pmOt = await request(fixture.app.getHttpServer())
      .post('/api/attendance/overtime')
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({
        attendanceDate: '2026-05-05',
        startTime: '2026-05-05T18:00:00.000Z',
        endTime: '2026-05-05T19:30:00.000Z',
        reason: 'PM self overtime request',
      })
      .expect(201);

    fixture.createdOvertimeIds.push(pmOt.body.data.id);

    // Manager attempting to approve their own request
    const res = await request(fixture.app.getHttpServer())
      .post(`/api/attendance/overtime/${pmOt.body.data.id}/approve`)
      .set('Authorization', `Bearer ${fixture.managerToken}`)
      .send({})
      .expect(403);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Self-approval of overtime requests is strictly prohibited');
  });
}
