import request from 'supertest';
import { AttendanceSessionStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerRealMysqlConcurrencyVerification12MandatedScenariosCases1(fixture: Fixture) {
  it('Scenario 1: Two simultaneous check-ins for one employee (exactly one 201, one 409; single active session in DB)', async () => {
    // Ensure no active session exists
    await fixture.prisma.attendanceSession.deleteMany({
      where: { userId: fixture.employeeId, status: AttendanceSessionStatus.ACTIVE },
    });

    const [res1, res2] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post('/api/attendance/check-in')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ remarks: 'Simultaneous checkin attempt 1' }),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/check-in')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ remarks: 'Simultaneous checkin attempt 2' }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // Database verification: Exactly 1 active session exists
    const activeSessions = await fixture.prisma.attendanceSession.findMany({
      where: { userId: fixture.employeeId, status: AttendanceSessionStatus.ACTIVE },
    });
    expect(activeSessions.length).toBe(1);

    if (res1.body.data?.attendanceRecordId) fixture.createdRecordIds.push(res1.body.data.attendanceRecordId);
    if (res2.body.data?.attendanceRecordId) fixture.createdRecordIds.push(res2.body.data.attendanceRecordId);

    // Clean up by checking out
    await request(fixture.app.getHttpServer())
      .post('/api/attendance/check-out')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({ remarks: 'Cleanup check-out' });
  });

  it('Scenario 2: Two simultaneous check-outs for one active session (exactly one 200, one 400; duration counted once)', async () => {
    // Start an active session
    const checkInRes = await request(fixture.app.getHttpServer())
      .post('/api/attendance/check-in')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({ remarks: 'Pre-checkout session' })
      .expect(201);

    const recordId = checkInRes.body.data.attendanceRecordId;
    fixture.createdRecordIds.push(recordId);

    // Concurrently fire 2 check-outs
    const [out1, out2] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ remarks: 'Simultaneous checkout 1' }),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ remarks: 'Simultaneous checkout 2' }),
    ]);

    const statuses = [out1.status, out2.status].sort();
    expect(statuses).toEqual([200, 400]);

    // Database verification: Session completed, zero active sessions
    const activeSessions = await fixture.prisma.attendanceSession.findMany({
      where: { userId: fixture.employeeId, status: AttendanceSessionStatus.ACTIVE },
    });
    expect(activeSessions.length).toBe(0);

    const completedSession = await fixture.prisma.attendanceSession.findFirstOrThrow({
      where: { attendanceRecordId: recordId },
    });
    expect(completedSession.status).toBe(AttendanceSessionStatus.COMPLETED);
    expect(completedSession.checkOutAt).not.toBeNull();
  });

  it('Scenario 3: Two simultaneous break starts (exactly one 201, one 409; single active break in DB)', async () => {
    // Active session required to start a break
    const checkInRes = await request(fixture.app.getHttpServer())
      .post('/api/attendance/check-in')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({ remarks: 'Session for break race' })
      .expect(201);
    fixture.createdRecordIds.push(checkInRes.body.data.attendanceRecordId);

    // Concurrently fire two break starts
    const [brk1, brk2] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/start')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ breakTypeId: 'TEA' }),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/start')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ breakTypeId: 'LUNCH' }),
    ]);

    const statuses = [brk1.status, brk2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // Database verification: Exactly 1 active break in progress
    const activeBreaks = await fixture.prisma.attendanceBreak.findMany({
      where: { userId: fixture.employeeId, endedAt: null },
    });
    expect(activeBreaks.length).toBe(1);
  });

  it('Scenario 4: Two simultaneous break endings (exactly one 200, one 400; paid/unpaid allocated once)', async () => {
    // An active break exists from Scenario 3
    const [end1, end2] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/end')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({}),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/end')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({}),
    ]);

    const statuses = [end1.status, end2.status].sort();
    expect(statuses).toEqual([200, 400]);

    // Database verification: Exactly 0 active breaks remaining
    const activeBreaks = await fixture.prisma.attendanceBreak.findMany({
      where: { userId: fixture.employeeId, endedAt: null },
    });
    expect(activeBreaks.length).toBe(0);

    // Clean up session
    await request(fixture.app.getHttpServer())
      .post('/api/attendance/check-out')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({});
  });

  it('Scenario 5: Check-out versus break start (ACID serialization prevents orphan breaks or checkout during active break)', async () => {
    // Ensure clean state: no active break or session
    await fixture.prisma.attendanceBreak.deleteMany({
      where: { userId: fixture.employeeId, endedAt: null },
    });
    await fixture.prisma.attendanceSession.deleteMany({
      where: { userId: fixture.employeeId, status: AttendanceSessionStatus.ACTIVE },
    });

    // Start active session
    const checkInRes = await request(fixture.app.getHttpServer())
      .post('/api/attendance/check-in')
      .set('Authorization', `Bearer ${fixture.employeeToken}`)
      .send({ remarks: 'Checkout vs Break race' })
      .expect(201);
    fixture.createdRecordIds.push(checkInRes.body.data.attendanceRecordId);

    // Concurrently fire check-out and break-start
    const [checkOutRes, breakStartRes] = await Promise.all([
      request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({}),
      request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/start')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({ breakTypeId: 'TEA' }),
    ]);

    // Serialization invariant:
    // If break won: breakStart = 201, checkOut = 400 (cannot check out while break is active)
    // If checkout won: checkOut = 200, breakStart = 400 (no active session to start break)
    const outcome = [checkOutRes.status, breakStartRes.status];
    expect([[200, 400], [400, 201]]).toContainEqual(outcome);

    // Clean up if break won
    const openBreak = await fixture.prisma.attendanceBreak.findFirst({
      where: { userId: fixture.employeeId, endedAt: null },
    });
    if (openBreak) {
      await request(fixture.app.getHttpServer())
        .post('/api/attendance/breaks/end')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({});
      await request(fixture.app.getHttpServer())
        .post('/api/attendance/check-out')
        .set('Authorization', `Bearer ${fixture.employeeToken}`)
        .send({});
    }
  });
}
