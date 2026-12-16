import { BadRequestException, ConflictException } from '@nestjs/common';
import { getKolkataDateString } from '../../tasks/utils/task-time.util';
import { integer, requiredText } from '../../settings/utils/settings-input.util';
import { trainingIds } from '../../training/services/training-work-context.service';
import type { Tx } from '../../settings/services/settings-store.service';

export const maxWorkSeconds = 18 * 60 * 60;
export const businessWorkDay = (instant: Date) => new Date(getKolkataDateString(instant) + 'T00:00:00Z');
export const contextFields = ['description', 'workType', 'projectId', 'milestoneId', 'taskId', 'departmentId', ...trainingIds] as const;

export function seconds(start: Date, end: Date) {
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 1000));
}

export const workInstant = (value: unknown) => {
  const text = requiredText(value, 'work timestamp', 35, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/);
  const date = new Date(text);
  const localDay = new Date(text.slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(localDay.getTime()) ||
      localDay.toISOString().slice(0, 10) !== text.slice(0, 10)) throw new BadRequestException('Invalid work timestamp.');
  return date;
};

export function manualInterval(input: Record<string, unknown>, now = new Date()) {
  const startedAt = workInstant(input.startedAt);
  if ((input.endedAt === undefined) === (input.durationSeconds === undefined))
    throw new BadRequestException('Supply either the end time or the duration with a start time.');
  const endedAt = input.endedAt !== undefined ? workInstant(input.endedAt) :
    new Date(startedAt.getTime() + integer(input.durationSeconds, 'duration seconds', 1, maxWorkSeconds) * 1000);
  const duration = seconds(startedAt, endedAt);
  if (duration < 1 || duration > maxWorkSeconds || endedAt > now)
    throw new BadRequestException('Work must last between one second and eighteen hours and end in the past.');
  return { startedAt, endedAt, duration };
}

export async function availableInterval(tx: Tx, employeeId: string, start: Date, end: Date, excludedIds: string[] = []) {
  const legacy = await tx.taskTimeEntry.findFirst({ where: { userId: employeeId, isSuperseded: false,
    startedAt: { lt: end }, OR: [{ endedAt: null }, { endedAt: { gt: start } }] }, select: { id: true } });
  const shared = await tx.workInterval.findFirst({ where: {
    startedAt: { lt: end }, OR: [{ endedAt: null }, { endedAt: { gt: start } }],
    log: { employeeId, id: { notIn: excludedIds }, NOT: { correction: { is: { status: 'APPROVED' } } } },
  }, select: { id: true } });
  if (legacy || shared) throw new ConflictException('The work interval overlaps an existing entry.');
}

export async function runningAvailable(tx: Tx, employeeId: string, now: Date) {
  if (await tx.taskTimeEntry.findFirst({ where: { userId: employeeId, status: 'RUNNING', endedAt: null }, select: { id: true } }))
    throw new ConflictException('Stop the running legacy Task timer first.');
  if (await tx.workLog.findUnique({ where: { runningEmployeeId: employeeId }, select: { id: true } }))
    throw new ConflictException('Another Work Log timer is already running.');
  await availableInterval(tx, employeeId, now, new Date(now.getTime() + 1));
}
