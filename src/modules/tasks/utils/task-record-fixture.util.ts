import { Test, TestingModule } from '@nestjs/testing';
import { TaskRecordAccessService } from '../services/task-record-access.service';
import { TaskCreateService } from '../services/task-create.service';
import { TaskReadService } from '../services/task-read.service';
import { TaskRecordWriteService } from '../services/task-record-write.service';
import { TaskAssignmentService } from '../services/task-assignment.service';
import { TaskTagService } from '../services/task-tag.service';
import { PrismaService } from '../../../database/prisma.service';
import { TaskCodeService } from '../services/task-code.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { TaskTimerAutoPauseService } from '../services/task-timer-auto-pause.service';
import { TaskWorkflowAccessService } from '../services/task-workflow-access.service';
import { DataScope } from '../../../generated/prisma/enums';

export async function createTasksServiceFixture() {
  let prismaMock: any;
  let taskCodeServiceMock: any;
  let usersServiceMock: any;
  let taskTimerAutoPauseServiceMock: any;
  let tasksWorkflowServiceMock: any;

  prismaMock = {
    $transaction: jest.fn(async (cb) => cb(prismaMock)),
    $queryRaw: jest.fn(),
    task: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    taskAssignmentHistory: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    taskStatusHistory: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    taskActivityLog: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    taskTag: {
      upsert: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
    taskTagMapping: {
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
    userDepartment: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    employeeProfile: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    userPermission: {
      findFirst: jest.fn(),
    },
    userRole: {
      findMany: jest.fn(),
    },
  };

  taskCodeServiceMock = {
    generateNextCode: jest.fn().mockResolvedValue('TASK001'),
  };

  usersServiceMock = {
    resolveActorDataScope: jest.fn().mockResolvedValue(DataScope.ALL),
  };

  taskTimerAutoPauseServiceMock = {
    autoPauseRunningTask: jest.fn().mockResolvedValue(undefined),
  };

  tasksWorkflowServiceMock = {
    validateStatusTransition: jest.fn(),
  };

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      TaskRecordAccessService,
      TaskCreateService,
      TaskReadService,
      TaskRecordWriteService,
      TaskAssignmentService,
      TaskTagService,
      { provide: PrismaService, useValue: prismaMock },
      { provide: TaskCodeService, useValue: taskCodeServiceMock },
      { provide: UserScopeService, useValue: usersServiceMock },
      { provide: TaskTimerAutoPauseService, useValue: taskTimerAutoPauseServiceMock },
      { provide: TaskWorkflowAccessService, useValue: tasksWorkflowServiceMock },
    ],
  }).compile();

  const services = {
    taskRecordAccessService: module.get(TaskRecordAccessService),
    taskCreateService: module.get(TaskCreateService),
    taskReadService: module.get(TaskReadService),
    taskRecordWriteService: module.get(TaskRecordWriteService),
    taskAssignmentService: module.get(TaskAssignmentService),
    taskTagService: module.get(TaskTagService),
  };

  return { services, prismaMock, taskCodeServiceMock, usersServiceMock, taskTimerAutoPauseServiceMock, tasksWorkflowServiceMock };
}
