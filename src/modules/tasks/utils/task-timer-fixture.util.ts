import { TaskRecordAccessService } from '../services/task-record-access.service';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { TaskTimerAutoPauseService } from '../services/task-timer-auto-pause.service';
import { DataScope, TaskPriority, TaskStatus } from '../../../generated/prisma/client';
import { TaskTimerStartService } from '../services/task-timer-start.service';
import { TaskTimerStopService } from '../services/task-timer-stop.service';
import { TaskTimerStatusService } from '../services/task-timer-status.service';
import { TaskTimerAccessService } from '../services/task-timer-access.service';

export const mockEmployeeId = 'emp-001';

export const mockOtherEmployeeId = 'emp-002';

export const mockTaskId = 'task-100';

export const mockOtherTaskId = 'task-200';

export const baseMockTask = {
    id: mockTaskId,
    taskCode: 'TASK100',
    title: 'Test Task 100',
    status: TaskStatus.TODO,
    priority: TaskPriority.MEDIUM,
    assigneeId: mockEmployeeId,
    createdById: mockEmployeeId,
    departmentId: 'dept-1',
    deletedAt: null,
    assignee: { id: mockEmployeeId, name: 'Alice', userType: { code: 'EMPLOYEE' } },
    createdByUser: { id: mockEmployeeId, name: 'Alice' },
    department: { id: 'dept-1', name: 'Engineering' },
  };

export async function createTaskTimerFixture() {
  let prismaMock: any;
  let usersServiceMock: any;
  let autoPauseServiceMock: any;
  prismaMock = {
      $transaction: jest.fn(async (cb) => cb(prismaMock)),
      $queryRaw: jest.fn(),
      task: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      taskTimeEntry: {
        create: jest.fn(),
        update: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      taskTimePause: {
        create: jest.fn(),
        update: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
      },
      taskStatusHistory: {
        create: jest.fn(),
      },
      taskActivityLog: {
        create: jest.fn(),
      },
      userDepartment: {
        findMany: jest.fn().mockResolvedValue([{ departmentId: 'dept-1' }]),
      },
      employeeProfile: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
  usersServiceMock = {
      resolveActorDataScope: jest.fn().mockResolvedValue(DataScope.OWN),
    };
  autoPauseServiceMock = {
      autoPauseRunningTask: jest.fn().mockResolvedValue({ paused: false }),
    };
  const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaskTimerStartService,
        TaskTimerStopService,
        TaskTimerStatusService,
        TaskTimerAccessService,
        TaskRecordAccessService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: UserScopeService, useValue: usersServiceMock },
        { provide: TaskTimerAutoPauseService, useValue: autoPauseServiceMock },
      ],
    }).compile();
  return {
      prismaMock, usersServiceMock, autoPauseServiceMock,
      taskTimerStartService: module.get(TaskTimerStartService),
      taskTimerStopService: module.get(TaskTimerStopService),
      taskTimerStatusService: module.get(TaskTimerStatusService),
    };
}
