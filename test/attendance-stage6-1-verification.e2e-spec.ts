import { registerAttendanceSchemaCases } from './attendance-stage6-1/attendance-schema.cases';
import { registerAttendanceOvertimeCases } from './attendance-stage6-1/attendance-overtime.cases';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import {
  AttendanceSessionStatus,
  AttendanceCorrectionStatus,
  VerificationOutcome,
} from '../src/generated/prisma/enums';

describe('Stage 6.1: Attendance Database Architecture Verification (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let testUserId: string;
  let shiftDefId: string;
  let attendanceRecordId: string;
  const testDate = new Date('2026-11-04T00:00:00.000Z');

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get<PrismaService>(PrismaService);

    // Find an active employee
    const user = await prisma.user.findFirst({
      where: { status: 'ACTIVE', deletedAt: null },
    });
    if (!user) {
      throw new Error('No active user found in database for testing.');
    }
    testUserId = user.id;

    // Ensure a standard shift definition exists
    let shiftDef = await prisma.shiftDefinition.findUnique({
      where: { code: 'STD_09_18_TEST' },
    });
    if (!shiftDef) {
      shiftDef = await prisma.shiftDefinition.create({
        data: {
          code: 'STD_09_18_TEST',
          name: 'Standard General Shift Test',
          startTime: '09:00',
          endTime: '18:00',
          breakPolicySnapshot: JSON.stringify({
            paidAllowanceMinutes: 60,
            breakTypes: [{ code: 'LUNCH', maxDurationMinutes: 60 }],
          }),
        },
      });
    }
    shiftDefId = shiftDef.id;

    // Ensure daily attendance record exists
    let record = await prisma.attendanceRecord.findUnique({
      where: {
        unique_user_daily_attendance: {
          userId: testUserId,
          attendanceDate: testDate,
        },
      },
    });
    if (!record) {
      record = await prisma.attendanceRecord.create({
        data: {
          userId: testUserId,
          shiftDefinitionId: shiftDefId,
          attendanceDate: testDate,
          shiftStartTimeSnapshot: new Date('2026-11-04T03:30:00.000Z'), // 09:00 IST
          shiftEndTimeSnapshot: new Date('2026-11-04T12:30:00.000Z'),   // 18:00 IST
          halfDayThresholdSecondsSnapshot: 14400,
          fullDayThresholdSecondsSnapshot: 28800,
          overtimeThresholdSecondsSnapshot: 32400,
          breakPolicySnapshot: shiftDef.breakPolicySnapshot,
        },
      });
    }
    attendanceRecordId = record.id;
  });

  afterAll(async () => {
    // Clean up test data
    if (attendanceRecordId) {
      await prisma.attendanceEvidenceVerification.deleteMany({
        where: { correctionRequest: { attendanceRecordId } },
      });
      await prisma.attendanceCorrectionRequest.deleteMany({
        where: { attendanceRecordId },
      });
      await prisma.attendanceBreak.deleteMany({
        where: { attendanceRecordId },
      });
      await prisma.attendanceSession.deleteMany({
        where: { attendanceRecordId },
      });
    }
    await app.close();
  });

  registerAttendanceSchemaCases(() => prisma);

  describe('2. Active Session Concurrency & Unique-Index Enforcement', () => {
    let activeSessionId: string;

    it('should allow inserting an initial ACTIVE session', async () => {
      const session = await prisma.attendanceSession.create({
        data: {
          attendanceRecordId,
          userId: testUserId,
          rawCheckInAt: new Date(),
          checkInAt: new Date(),
          status: AttendanceSessionStatus.ACTIVE,
        },
      });
      expect(session.id).toBeDefined();
      expect(session.status).toBe(AttendanceSessionStatus.ACTIVE);
      activeSessionId = session.id;
    });

    it('should REJECT a concurrent second ACTIVE session for the same user (Duplicate active_session_user_id)', async () => {
      let threwError = false;
      try {
        await prisma.attendanceSession.create({
          data: {
            attendanceRecordId,
            userId: testUserId,
            rawCheckInAt: new Date(),
            checkInAt: new Date(),
            status: AttendanceSessionStatus.ACTIVE,
          },
        });
      } catch (err: any) {
        threwError = true;
        // Prisma code P2002 represents Unique constraint violation
        expect(err.code).toBe('P2002');
      }
      expect(threwError).toBe(true);
    });

    it('should allow completing the first session (status = COMPLETED) and then inserting a new ACTIVE session', async () => {
      await prisma.attendanceSession.update({
        where: { id: activeSessionId },
        data: {
          checkOutAt: new Date(),
          status: AttendanceSessionStatus.COMPLETED,
          durationSeconds: 3600,
        },
      });

      // Now inserting a second ACTIVE session must succeed because the first has status = COMPLETED (virtual column = NULL)
      const secondSession = await prisma.attendanceSession.create({
        data: {
          attendanceRecordId,
          userId: testUserId,
          rawCheckInAt: new Date(),
          checkInAt: new Date(),
          status: AttendanceSessionStatus.ACTIVE,
        },
      });
      expect(secondSession.id).toBeDefined();

      // Clean up second session
      await prisma.attendanceSession.delete({ where: { id: secondSession.id } });
    });
  });

  describe('3. Active Break Concurrency & Unique-Index Enforcement', () => {
    let activeBreakId: string;

    it('should allow inserting an initial ACTIVE break (endedAt = null)', async () => {
      const brk = await prisma.attendanceBreak.create({
        data: {
          attendanceRecordId,
          userId: testUserId,
          breakTypeId: 'LUNCH',
          startedAt: new Date(),
          endedAt: null,
        },
      });
      expect(brk.id).toBeDefined();
      activeBreakId = brk.id;
    });

    it('should REJECT a concurrent second active break for the same user (endedAt = null)', async () => {
      let threwError = false;
      try {
        await prisma.attendanceBreak.create({
          data: {
            attendanceRecordId,
            userId: testUserId,
            breakTypeId: 'TEA',
            startedAt: new Date(),
            endedAt: null,
          },
        });
      } catch (err: any) {
        threwError = true;
        expect(err.code).toBe('P2002');
      }
      expect(threwError).toBe(true);
    });

    it('should allow ending the break (endedAt set) and then inserting a new active break', async () => {
      await prisma.attendanceBreak.update({
        where: { id: activeBreakId },
        data: {
          endedAt: new Date(),
          paidDurationSeconds: 900,
        },
      });

      const secondBreak = await prisma.attendanceBreak.create({
        data: {
          attendanceRecordId,
          userId: testUserId,
          breakTypeId: 'TEA',
          startedAt: new Date(),
          endedAt: null,
        },
      });
      expect(secondBreak.id).toBeDefined();

      // Clean up second break
      await prisma.attendanceBreak.delete({ where: { id: secondBreak.id } });
    });
  });

  describe('4. Concurrent Service-Level Check-in Test', () => {
    it('should handle simultaneous check-in attempts so exactly one succeeds and one is rejected', async () => {
      // Clean up any remaining sessions
      await prisma.attendanceSession.deleteMany({ where: { attendanceRecordId } });

      const results = await Promise.allSettled([
        prisma.attendanceSession.create({
          data: {
            attendanceRecordId,
            userId: testUserId,
            rawCheckInAt: new Date(),
            checkInAt: new Date(),
            status: AttendanceSessionStatus.ACTIVE,
          },
        }),
        prisma.attendanceSession.create({
          data: {
            attendanceRecordId,
            userId: testUserId,
            rawCheckInAt: new Date(),
            checkInAt: new Date(),
            status: AttendanceSessionStatus.ACTIVE,
          },
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(fulfilled.length).toBe(1);
      expect(rejected.length).toBe(1);
    });
  });

  describe('5. Composite Ownership & Evidence Verification', () => {
    it('should create and verify AttendanceEvidenceVerification entity linked to AttendanceCorrectionRequest', async () => {
      // Find completed session
      const session = await prisma.attendanceSession.findFirst({
        where: { attendanceRecordId },
      });
      expect(session).toBeDefined();

      const correction = await prisma.attendanceCorrectionRequest.create({
        data: {
          attendanceRecordId,
          userId: testUserId,
          attendanceSessionId: session!.id,
          requestedCheckInAt: new Date('2026-11-04T03:30:00.000Z'),
          requestedCheckOutAt: new Date('2026-11-04T12:45:00.000Z'),
          reason: 'Emergency server outage resolution after hours',
          status: AttendanceCorrectionStatus.PENDING,
        },
      });
      expect(correction.id).toBeDefined();

      const verification = await prisma.attendanceEvidenceVerification.create({
        data: {
          correctionRequestId: correction.id,
          reviewerUserId: testUserId,
          evidenceReference: 'https://github.com/slashinfotech/crm/pull/402',
          outcome: VerificationOutcome.VERIFIED,
          verificationNotes: 'Verified PR merge timestamp at 18:15 IST and Git commit logs.',
        },
      });
      expect(verification.id).toBeDefined();
      expect(verification.outcome).toBe(VerificationOutcome.VERIFIED);
    });
  });

  registerAttendanceOvertimeCases();
});

