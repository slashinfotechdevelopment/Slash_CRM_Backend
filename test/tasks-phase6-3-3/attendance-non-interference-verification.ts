import type { Fixture } from './fixture';

export function registerAttendanceNonInterferenceVerification(fixture: Fixture) {
  describe('9. Attendance Non-Interference Verification', () => {
    it('Scenario 15: Task timer actions do NOT create or mutate attendance breaks or sessions', async () => {
      const attSessions = await fixture.prisma.attendanceSession.count({
        where: { userId: fixture.emp1DeptAId },
      });
      const attBreaks = await fixture.prisma.attendanceBreak.count({
        where: { attendanceRecord: { userId: fixture.emp1DeptAId } },
      });

      // Pure task timers should have 0 attendance sessions / breaks created
      expect(attSessions).toBe(0);
      expect(attBreaks).toBe(0);
    });
  });
}
