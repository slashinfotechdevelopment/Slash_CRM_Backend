import { BadRequestException, ConflictException } from '@nestjs/common';
import { SupportStatus } from '../../../generated/prisma/enums';

const s = SupportStatus;
const allowed: Record<SupportStatus, readonly SupportStatus[]> = {
  OPEN: [s.IN_PROGRESS, s.ON_HOLD, s.CANCELLED],
  ASSIGNED: [s.OPEN, s.IN_PROGRESS, s.ON_HOLD, s.CANCELLED],
  IN_PROGRESS: [s.WAITING_CUSTOMER, s.ON_HOLD, s.RESOLVED, s.CANCELLED],
  WAITING_CUSTOMER: [s.IN_PROGRESS, s.ON_HOLD, s.RESOLVED, s.CANCELLED],
  ON_HOLD: [s.IN_PROGRESS, s.CANCELLED],
  RESOLVED: [s.CLOSED, s.REOPENED],
  CLOSED: [s.REOPENED],
  REOPENED: [s.IN_PROGRESS, s.ON_HOLD, s.CANCELLED],
  CANCELLED: [],
};

export function transition(from: SupportStatus, to: SupportStatus, reason?: string) {
  if (!allowed[from].includes(to)) throw new ConflictException('This ticket transition is unavailable.');
  if (([s.ON_HOLD, s.CANCELLED, s.REOPENED] as SupportStatus[]).includes(to) && !reason?.trim()) {
    throw new BadRequestException('A reason is required for this transition.');
  }
  if (to === s.RESOLVED && (reason?.trim().length ?? 0) < 10) {
    throw new BadRequestException('Enter resolution details with at least 10 characters.');
  }
}

export function withinReopeningWindow(closedAt: Date | null, resolvedAt: Date | null, days: number, now: Date) {
  const anchor = closedAt ?? resolvedAt;
  return days > 0 && !!anchor && now.getTime() <= anchor.getTime() + days * 86_400_000;
}
