import type { Fixture } from './fixture';

export function registerCleanup(fixture: Fixture) {
  afterAll(async () => {
    if (fixture.testShiftId) {
      const recs = await fixture.prisma.attendanceRecord.findMany({
        where: { shiftDefinitionId: fixture.testShiftId },
        select: { id: true },
      });
      const recIds = Array.from(new Set([...fixture.createdRecordIds, ...recs.map((r) => r.id)]));
      if (recIds.length > 0) {
        const corrReqs = await fixture.prisma.attendanceCorrectionRequest.findMany({
          where: { attendanceRecordId: { in: recIds } },
          select: { id: true },
        });
        const allCorrIds = Array.from(new Set([...fixture.createdCorrectionIds, ...corrReqs.map((c) => c.id)]));
        if (allCorrIds.length > 0) {
          await fixture.prisma.attendanceEvidenceVerification.deleteMany({
            where: { correctionRequestId: { in: allCorrIds } },
          });
          await fixture.prisma.attendanceCorrectionRequest.deleteMany({
            where: { id: { in: allCorrIds } },
          });
        }
        await fixture.prisma.attendanceBreak.deleteMany({
          where: { attendanceRecordId: { in: recIds } },
        });
        await fixture.prisma.attendanceSession.deleteMany({
          where: { attendanceRecordId: { in: recIds } },
        });
        await fixture.prisma.attendanceRecord.deleteMany({
          where: { id: { in: recIds } },
        });
      }
      await fixture.prisma.employeeShiftAssignment.deleteMany({
        where: { shiftDefinitionId: fixture.testShiftId },
      });
      await fixture.prisma.shiftDefinition.deleteMany({
        where: { code: 'TEST_SHIFT_626' },
      });
    } else {
      if (fixture.createdCorrectionIds.length > 0) {
        await fixture.prisma.attendanceEvidenceVerification.deleteMany({
          where: { correctionRequestId: { in: fixture.createdCorrectionIds } },
        });
        await fixture.prisma.attendanceCorrectionRequest.deleteMany({
          where: { id: { in: fixture.createdCorrectionIds } },
        });
      }
      if (fixture.createdRecordIds.length > 0) {
        await fixture.prisma.attendanceBreak.deleteMany({
          where: { attendanceRecordId: { in: fixture.createdRecordIds } },
        });
        await fixture.prisma.attendanceSession.deleteMany({
          where: { attendanceRecordId: { in: fixture.createdRecordIds } },
        });
        await fixture.prisma.attendanceRecord.deleteMany({
          where: { id: { in: fixture.createdRecordIds } },
        });
      }
    }
    if (fixture.createdOtherUserId) {
      await fixture.prisma.employeeShiftAssignment.deleteMany({ where: { userId: fixture.createdOtherUserId } });
      await fixture.prisma.employeeProfile.deleteMany({ where: { userId: fixture.createdOtherUserId } });
      await fixture.prisma.userSession.deleteMany({ where: { userId: fixture.createdOtherUserId } });
      await fixture.prisma.userRole.deleteMany({ where: { userId: fixture.createdOtherUserId } });
      await fixture.prisma.userDepartment.deleteMany({ where: { userId: fixture.createdOtherUserId } });
      await fixture.prisma.user.delete({ where: { id: fixture.createdOtherUserId } });
    }
    await fixture.app.close();
  });
}
