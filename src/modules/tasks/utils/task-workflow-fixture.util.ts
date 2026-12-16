import { TaskRecordAccessService } from '../services/task-record-access.service';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../database/prisma.service';
import { UserScopeService } from '../../users/services/user-scope.service';
import { TaskTimerAutoPauseService } from '../services/task-timer-auto-pause.service';
import { DataScope } from '../../../generated/prisma/client';
import { TaskWorkflowAccessService } from '../services/task-workflow-access.service';
import { TaskReviewService } from '../services/task-review.service';
import { TaskReviewDecisionService } from '../services/task-review-decision.service';
import { TaskCommentService } from '../services/task-comment.service';
import { TaskAttachmentService } from '../services/task-attachment.service';
import { TaskLifecycleService } from '../services/task-lifecycle.service';
import { MediaUploadService } from '../storage/services/media-upload.service';
import { MediaDownloadService } from '../storage/services/media-download.service';
import { MediaLifecycleService } from '../storage/services/media-lifecycle.service';

export async function createTaskWorkflowFixture() {
  let prismaMock: any;
  let usersServiceMock: any;
  let taskTimerAutoPauseServiceMock: any;
  let mediaStorageServiceMock: any;
  prismaMock = {
      $transaction: jest.fn(async (cb) => cb(prismaMock)),
      task: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      taskReview: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      taskStatusHistory: {
        create: jest.fn(),
      },
      taskActivityLog: {
        create: jest.fn(),
      },
      taskComment: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
      },
      media: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      mediaAttachment: {
        create: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        delete: jest.fn(),
      },
      userDepartment: {
        findMany: jest.fn().mockResolvedValue([{ departmentId: 'dept_dev' }]),
      },
      employeeProfile: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      userPermission: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      userRole: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
  usersServiceMock = {
      resolveActorDataScope: jest.fn().mockResolvedValue(DataScope.ALL),
    };
  taskTimerAutoPauseServiceMock = {
      autoPauseRunningTask: jest.fn().mockResolvedValue(undefined),
    };
  mediaStorageServiceMock = {
      processBinaryUpload: jest.fn(),
      prepareDownload: jest.fn(),
      preparePreview: jest.fn(),
      rescanAttachment: jest.fn(),
      deleteAttachment: jest.fn(),
    };
  const module: TestingModule = await Test.createTestingModule({
      providers: [
        TaskWorkflowAccessService,
        TaskRecordAccessService,
        TaskReviewService,
        TaskReviewDecisionService,
        TaskCommentService,
        TaskAttachmentService,
        TaskLifecycleService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: UserScopeService, useValue: usersServiceMock },
        { provide: TaskTimerAutoPauseService, useValue: taskTimerAutoPauseServiceMock },
        { provide: MediaUploadService, useValue: mediaStorageServiceMock },
        { provide: MediaDownloadService, useValue: mediaStorageServiceMock },
        { provide: MediaLifecycleService, useValue: mediaStorageServiceMock },
      ],
    }).compile();
  return {
      prismaMock, usersServiceMock, taskTimerAutoPauseServiceMock, mediaStorageServiceMock,
      taskWorkflowAccessService: module.get(TaskWorkflowAccessService),
      taskReviewService: module.get(TaskReviewService),
      taskReviewDecisionService: module.get(TaskReviewDecisionService),
      taskCommentService: module.get(TaskCommentService),
      taskAttachmentService: module.get(TaskAttachmentService),
      taskLifecycleService: module.get(TaskLifecycleService),
    };
}
