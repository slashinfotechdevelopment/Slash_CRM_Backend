import { AttendanceStatus, LeaveRequestStatus, RecordStatus } from '../../../generated/prisma/enums';
import type { Prisma } from '../../../generated/prisma/client';
import { status, type QueryContext } from '../utils/insight-query.util';

export async function people(c: QueryContext, permission: string): Promise<Prisma.UserWhereInput> {
  const { actor, tx, access, filters: f } = c;
  return { AND: [await access.people(tx, actor, permission), {
    id: f.employee, userType: { code: 'EMPLOYEE' },
    departments: f.department ? { some: { departmentId: f.department } } : undefined,
  }] };
}

export async function attendance(c: QueryContext): Promise<Prisma.AttendanceRecordWhereInput> {
  return { status: status(c.filters.status, AttendanceStatus),
    ...(c.personal ? { userId: c.actor.sub } : { user: await people(c, 'attendance.view') }) };
}
export async function leave(c: QueryContext): Promise<Prisma.LeaveRequestWhereInput> {
  return { status: status(c.filters.status, LeaveRequestStatus),
    ...(c.personal ? { userId: c.actor.sub } : { user: await people(c, 'leave.view_requests') }) };
}
export async function employees(c: QueryContext): Promise<Prisma.UserWhereInput> {
  return { AND: [await people(c, 'users.view'), { status: status(c.filters.status, RecordStatus) }] };
}
