import { LeaveRequestStatus } from '../../../generated/prisma/enums';

export function leaveReviewBlock(status: LeaveRequestStatus, requesterId: string, actorId: string) {
  if (status !== LeaveRequestStatus.PENDING) return 'STATUS';
  return requesterId === actorId ? 'SELF' : null;
}
