import type { PrismaService } from '../../src/database/prisma.service';
import { parseKolkataDateToUtc } from '../../src/modules/tasks/utils/task-time.util';
import { randomUUID } from 'node:crypto';

export async function createDemoSmokeFixtures(prisma: PrismaService) {
  const suffix = randomUUID().slice(0, 12);
  const fixtures = await prisma.$transaction(async (tx) => {
    const [developer, manager, hr, development, humanResources] =
      await Promise.all([
        tx.user.findUniqueOrThrow({ where: { userCode: 'EMP030' } }),
        tx.user.findUniqueOrThrow({ where: { userCode: 'EMP027' } }),
        tx.user.findUniqueOrThrow({ where: { userCode: 'EMP037' } }),
        tx.department.findUniqueOrThrow({ where: { code: 'DEVELOPMENT' } }),
        tx.department.findUniqueOrThrow({ where: { code: 'HR' } }),
      ]);
    const today = parseKolkataDateToUtc(new Date());
    const workstation = await tx.task.create({
      data: {
        taskCode: 'DEMO-DEV-' + suffix,
        title: 'Demo development task',
        description: 'Isolated fixture',
        departmentId: development.id,
        createdById: manager.id,
        assigneeId: developer.id,
        status: 'IN_PROGRESS',
        startDate: today,
      },
    });
    const external = await tx.task.create({
      data: {
        taskCode: 'DEMO-HR-' + suffix,
        title: 'Demo HR task',
        description: 'Isolated fixture',
        departmentId: humanResources.id,
        createdById: hr.id,
        assigneeId: hr.id,
        startDate: today,
      },
    });
    const timer = await tx.taskTimeEntry.create({
      data: {
        taskId: workstation.id,
        userId: developer.id,
        workDate: today,
        startedAt: new Date(),
      },
    });
    const shift = await tx.shiftDefinition.create({
      data: {
        code: 'DEMO-E2E-' + suffix,
        name: 'Demo smoke shift',
        startTime: '09:00',
        endTime: '18:00',
        breakPolicySnapshot: '{"breakTypes":[]}',
      },
    });
    const records: string[] = [];
    const date = new Date(today.getTime() - 86400000);
    const dateText = date.toISOString().slice(0, 10);
    for (const user of [manager, hr]) {
      const prior = await tx.attendanceRecord.findUnique({
        where: { unique_user_daily_attendance: { userId: user.id, attendanceDate: date } },
        select: { id: true },
      });
      if (prior) continue;
      const record = await tx.attendanceRecord.create({
        data: {
          userId: user.id,
          shiftDefinitionId: shift.id,
          attendanceDate: date,
          status: 'PRESENT',
          shiftStartTimeSnapshot: new Date(dateText + 'T03:30:00.000Z'),
          shiftEndTimeSnapshot: new Date(dateText + 'T12:30:00.000Z'),
          halfDayThresholdSecondsSnapshot: 14400,
          fullDayThresholdSecondsSnapshot: 28800,
          overtimeThresholdSecondsSnapshot: 32400,
          breakPolicySnapshot: shift.breakPolicySnapshot,
        },
      });
      records.push(record.id);
    }
    return {
      taskIds: [workstation.id, external.id],
      developerTaskCode: workstation.taskCode,
      hrTaskCode: external.taskCode,
      timerId: timer.id,
      shiftId: shift.id,
      records,
    };
  });

  const dispose = async () => {
    await prisma.$transaction(async (tx) => {
      await tx.taskTimeEntry.deleteMany({ where: { id: fixtures.timerId } });
      await tx.task.deleteMany({ where: { id: { in: fixtures.taskIds } } });
      await tx.attendanceRecord.deleteMany({
        where: { id: { in: fixtures.records } },
      });
      await tx.shiftDefinition.deleteMany({ where: { id: fixtures.shiftId } });
    });
  };
  return { developerTaskCode: fixtures.developerTaskCode, hrTaskCode: fixtures.hrTaskCode, dispose };
}
