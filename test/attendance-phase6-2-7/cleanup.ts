import type { Fixture } from './fixture';

export function registerCleanup(fixture: Fixture) {
  afterAll(async () => {
    // Cleanup records and reconciliation runs created during tests
    if (fixture.createdRecordIds.length > 0) {
      await fixture.prisma.attendanceAnomaly.deleteMany({
        where: { attendanceRecordId: { in: fixture.createdRecordIds } },
      });
      await fixture.prisma.attendanceBreak.deleteMany({
        where: { attendanceRecordId: { in: fixture.createdRecordIds } },
      });
      await fixture.prisma.attendanceCorrectionRequest.deleteMany({
        where: { attendanceRecordId: { in: fixture.createdRecordIds } },
      });
      await fixture.prisma.attendanceSession.deleteMany({
        where: { attendanceRecordId: { in: fixture.createdRecordIds } },
      });
      await fixture.prisma.attendanceRecord.deleteMany({
        where: { id: { in: fixture.createdRecordIds } },
      });
    }
    if (fixture.createdRunIds.length > 0) {
      await fixture.prisma.attendanceReconciliationRun.deleteMany({
        where: { id: { in: fixture.createdRunIds } },
      });
    }
    await fixture.app.close();
  });
}
