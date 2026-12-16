import type { Holiday, WeeklyOffPolicy } from '../../../generated/prisma/client';

export function weeklyOffDays(policies: Pick<WeeklyOffPolicy, 'scopeType' | 'userId' | 'departmentId' | 'location' | 'daysOfWeek'>[],
  userId: string, departmentId?: string, location?: string | null) {
  const candidates = [
    policies.find(row => row.scopeType === 'USER_OVERRIDE' && row.userId === userId),
    departmentId ? policies.find(row => row.scopeType === 'DEPARTMENT' && row.departmentId === departmentId) : undefined,
    location ? policies.find(row => row.scopeType === 'LOCATION' && row.location?.toUpperCase() === location.toUpperCase()) : undefined,
    policies.find(row => row.scopeType === 'GLOBAL'),
  ];
  for (const row of candidates) if (Array.isArray(row?.daysOfWeek)) return row.daysOfWeek as number[];
  return [0];
}

export function recognizedHoliday(holidays: Pick<Holiday, 'scopeType' | 'departmentId'>[], departmentId?: string) {
  return holidays.some(row => row.scopeType === 'GLOBAL' || row.scopeType === 'DEPARTMENT' && row.departmentId === departmentId);
}
