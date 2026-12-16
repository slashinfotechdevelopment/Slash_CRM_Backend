export function registerAttendanceOvertimeCases() {
  describe('6. Mathematical Overtime & Interval Intersection Formulation', () => {
    // Helper implementing the exact approved mathematical interval intersection
    function calculateOvertime({
      workIntervals,
      authorizedIntervals,
      unpaidBreakSegments,
      shiftEnd,
      dailyThresholdSeconds,
    }: {
      workIntervals: [number, number][];
      authorizedIntervals: [number, number][];
      unpaidBreakSegments: [number, number][];
      shiftEnd: number;
      dailyThresholdSeconds: number;
    }) {
      // 1. Post-shift work intervals
      const postShiftWork: [number, number][] = [];
      for (const [start, end] of workIntervals) {
        const pStart = Math.max(start, shiftEnd);
        const pEnd = Math.max(end, shiftEnd);
        if (pEnd > pStart) {
          postShiftWork.push([pStart, pEnd]);
        }
      }

      // 2. Union of authorized intervals
      const sortedAuth = [...authorizedIntervals].sort((a, b) => a[0] - b[0]);
      const mergedAuth: [number, number][] = [];
      for (const cur of sortedAuth) {
        if (mergedAuth.length === 0) {
          mergedAuth.push([...cur]);
        } else {
          const prev = mergedAuth[mergedAuth.length - 1];
          if (cur[0] <= prev[1]) {
            prev[1] = Math.max(prev[1], cur[1]);
          } else {
            mergedAuth.push([...cur]);
          }
        }
      }

      // 3. Intersect post-shift work with merged authorized intervals
      const authorizedWork: [number, number][] = [];
      for (const [wStart, wEnd] of postShiftWork) {
        for (const [aStart, aEnd] of mergedAuth) {
          const iStart = Math.max(wStart, aStart);
          const iEnd = Math.min(wEnd, aEnd);
          if (iEnd > iStart) {
            authorizedWork.push([iStart, iEnd]);
          }
        }
      }

      // 4. Subtract unpaid break segments from authorized work
      let eligibleSeconds = 0;
      for (const [awStart, awEnd] of authorizedWork) {
        let segDuration = awEnd - awStart;
        for (const [ubStart, ubEnd] of unpaidBreakSegments) {
          const oStart = Math.max(awStart, ubStart);
          const oEnd = Math.min(awEnd, ubEnd);
          if (oEnd > oStart) {
            segDuration -= (oEnd - oStart);
          }
        }
        eligibleSeconds += Math.max(0, segDuration);
      }

      // 5. Total daily net work
      let totalGross = 0;
      for (const [start, end] of workIntervals) {
        totalGross += (end - start);
      }
      let totalUnpaid = 0;
      for (const [ubStart, ubEnd] of unpaidBreakSegments) {
        totalUnpaid += (ubEnd - ubStart);
      }
      const totalDailyNet = Math.max(0, totalGross - totalUnpaid);
      const dailyExcess = Math.max(0, totalDailyNet - dailyThresholdSeconds);

      // 6. Credited overtime
      return Math.min(eligibleSeconds, dailyExcess);
    }

    it('Example 1: Work entirely inside authorization should credit full authorized post-shift work', () => {
      // Shift end: 18:00 (1080m). Auth: [18:00, 20:00] (1080m to 1200m).
      // Work: 09:00 to 19:30 (540m to 1170m = 630m). Paid break: 60m. Daily threshold: 8h (480m).
      const credited = calculateOvertime({
        workIntervals: [[540, 1170]],
        authorizedIntervals: [[1080, 1200]],
        unpaidBreakSegments: [],
        shiftEnd: 1080,
        dailyThresholdSeconds: 480,
      });
      // Post-shift: [1080, 1170] = 90m (1h 30m). Inside auth: 90m. Total net: 630m. Excess: 630 - 480 = 150m.
      expect(credited).toBe(90);
    });

    it('Example 2: Work entirely outside authorization should credit 0 overtime', () => {
      // Shift end: 18:00 (1080m). Auth: [18:00, 19:00] (1080m to 1140m).
      // Work: [20:00, 21:30] (1200m to 1290m). Post-shift work falls outside auth!
      const credited = calculateOvertime({
        workIntervals: [[540, 1080], [1200, 1290]],
        authorizedIntervals: [[1080, 1140]],
        unpaidBreakSegments: [],
        shiftEnd: 1080,
        dailyThresholdSeconds: 480,
      });
      expect(credited).toBe(0);
    });

    it('Example 3: Work partly inside authorization should only credit the overlapping portion', () => {
      // Auth: [18:00, 19:30] (1080m to 1170m = 90m). Work: [09:00, 20:30] (540m to 1230m).
      // Post-shift work: [1080, 1230] = 150m. Overlap with auth: [1080, 1170] = 90m.
      const credited = calculateOvertime({
        workIntervals: [[540, 1230]],
        authorizedIntervals: [[1080, 1170]],
        unpaidBreakSegments: [],
        shiftEnd: 1080,
        dailyThresholdSeconds: 480,
      });
      expect(credited).toBe(90);
    });

    it('Example 4: Overlapping authorization requests should be unioned and not inflate authorization', () => {
      // Request 1: [18:00, 19:30] (90m). Request 2: [19:00, 20:30] (90m). Union = [18:00, 20:30] = 150m.
      // Work: [09:00, 21:00] (540m to 1260m). Overlap with union: 150m.
      const credited = calculateOvertime({
        workIntervals: [[540, 1260]],
        authorizedIntervals: [[1080, 1170], [1140, 1230]],
        unpaidBreakSegments: [],
        shiftEnd: 1080,
        dailyThresholdSeconds: 480,
      });
      expect(credited).toBe(150); // 150m, not 180m!
    });

    it('Example 6: An authorized interval containing an unpaid break should deduct the break', () => {
      // Auth: [18:00, 20:00] (1080m to 1200m = 120m). Work: [09:00, 20:00] (540m to 1200m).
      // Unpaid break: [18:30, 19:30] (1110m to 1170m = 60m).
      // Eligible post-shift work = 120m - 60m = 60m.
      const credited = calculateOvertime({
        workIntervals: [[540, 1200]],
        authorizedIntervals: [[1080, 1200]],
        unpaidBreakSegments: [[1110, 1170]],
        shiftEnd: 1080,
        dailyThresholdSeconds: 480,
      });
      expect(credited).toBe(60);
    });
  });
}
