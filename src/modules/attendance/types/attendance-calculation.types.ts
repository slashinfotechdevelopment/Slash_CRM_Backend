import { AttendanceStatus } from '../../../generated/prisma/enums';
import { TimeInterval } from '../utils/attendance-interval.util';

export interface BreakAllocationItem {
  breakId: string;
  breakTypeId: string;
  totalDurationSeconds: number;
  paidDurationSeconds: number;
  unpaidDurationSeconds: number;
  isOutsideSession: boolean;
  interval: TimeInterval;
}

export interface CalculationResult {
  grossWorkingDurationSeconds: number;
  paidBreakDurationSeconds: number;
  unpaidBreakDurationSeconds: number;
  netWorkingDurationSeconds: number;
  verifiedOvertimeSeconds: number;
  status: AttendanceStatus;
  hasIntegrityAnomaly: boolean;
  anomalyType: string | null;
  anomalyDetails: string | null;
  hasIncompleteSession: boolean;
  hasIncompleteBreak: boolean;
  breakAllocations: BreakAllocationItem[];
  overtimeIntervals: TimeInterval[];
}
