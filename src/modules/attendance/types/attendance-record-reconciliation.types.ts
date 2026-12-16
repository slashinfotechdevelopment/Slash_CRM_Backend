export interface AttendanceRecordReconciliationOptions {
  now: Date;
  runId: string;
  forceReconcile?: boolean;
  actorUserId: string;
  markReconciled: () => void;
  markQuarantined: () => void;
}
