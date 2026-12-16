import type { Fixture } from './fixture';

export function registerCleanup(fixture: Fixture) {
  afterAll(async () => {
    // Thorough cleanup of all test records
    await fixture.purgeTestData();
    const validRunIds = fixture.createdRunIds.filter((id): id is string => typeof id === 'string' && id.length > 0);
    if (validRunIds.length > 0) {
      await fixture.prisma.attendanceReconciliationRun.deleteMany({
        where: { id: { in: validRunIds } },
      });
    }
    const validAssignIds = fixture.createdAssignmentIds.filter((id): id is string => typeof id === 'string' && id.length > 0);
    if (validAssignIds.length > 0) {
      await fixture.prisma.employeeShiftAssignment.deleteMany({
        where: { id: { in: validAssignIds } },
      });
    }
    await fixture.app.close();
  });
}
