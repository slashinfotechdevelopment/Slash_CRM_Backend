import type { Fixture } from './fixture';

export function registerCleanup(fixture: Fixture) {
  afterAll(async () => {
    try {
      if (!fixture.prisma) return;
      const userId = { in: fixture.createdUserIds };
      const shifts = [fixture.singleSessionShiftId, fixture.multiSessionShiftId, fixture.overnightShiftId]
        .filter((id): id is string => Boolean(id));
      await fixture.prisma.$transaction(async (tx) => {
        const rows = await tx.attendanceRecord.findMany({ where: { userId }, select: { id: true } });
        const attendanceRecordId = { in: rows.map(({ id }) => id) };
        await tx.attendanceCorrectionRequest.deleteMany({ where: { attendanceRecordId } });
        await tx.attendanceBreak.deleteMany({ where: { attendanceRecordId } });
        await tx.attendanceSession.deleteMany({ where: { attendanceRecordId } });
        await tx.attendanceRecord.deleteMany({ where: { id: attendanceRecordId } });
        await tx.employeeShiftAssignment.deleteMany({ where: { userId } });
        await tx.shiftDefinition.deleteMany({ where: { id: { in: shifts } } });
        await tx.userSession.deleteMany({ where: { id: { in: fixture.sessionIds } } });
        await tx.userRole.deleteMany({ where: { userId } });
        await tx.employeeProfile.deleteMany({ where: { userId } });
        await tx.user.deleteMany({ where: { id: userId } });
      });
    } finally {
      await fixture.app?.close();
    }
  });
}
