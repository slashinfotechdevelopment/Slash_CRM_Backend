import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { createTaskWorkflowFixture } from './utils/task-workflow-fixture.util';

describe('TasksWorkflowService (Unit Tests)', () => {
  let fixture: Awaited<ReturnType<typeof createTaskWorkflowFixture>>;

  beforeEach(async () => {
    fixture = await createTaskWorkflowFixture();
  });

  describe('Comments Collaboration', () => {
    it('should reject client accounts posting internal comments', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({ id: 'task_1', deletedAt: null });

      // Actor user type CLIENT is rejected from accessing internal tasks
      await expect(
        fixture.taskCommentService.addComment('task_1', 'client_1', 'CLIENT', {
          content: 'Internal note',
          isInternal: true,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject comment editing by a non-author user', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({ id: 'task_1', deletedAt: null });
      fixture.prismaMock.taskComment.findFirst.mockResolvedValue({
        id: 'com_1',
        taskId: 'task_1',
        userId: 'user_author',
        deletedAt: null,
      });

      await expect(
        fixture.taskCommentService.updateComment('task_1', 'com_1', 'user_other', 'EMPLOYEE', { content: 'Hacked' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow author to edit comment and preserve originalContent', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({ id: 'task_1', deletedAt: null });
      fixture.prismaMock.taskComment.findFirst.mockResolvedValue({
        id: 'com_1',
        taskId: 'task_1',
        userId: 'user_author',
        content: 'Original note',
        originalContent: null,
        deletedAt: null,
      });
      fixture.prismaMock.taskComment.update.mockResolvedValue({
        id: 'com_1',
        content: 'Edited note',
        isEdited: true,
      });

      const res = await fixture.taskCommentService.updateComment('task_1', 'com_1', 'user_author', 'EMPLOYEE', {
        content: 'Edited note',
      });

      expect(res.success).toBe(true);
      expect(fixture.prismaMock.taskComment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'com_1' },
          data: expect.objectContaining({
            content: 'Edited note',
            originalContent: 'Original note',
            isEdited: true,
          }),
        }),
      );
    });
  });

  describe('Attachments Validation', () => {
    it('should reject disallowed executable MIME types', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({ id: 'task_1', deletedAt: null });

      await expect(
        fixture.taskAttachmentService.addAttachment('task_1', 'user_1', 'EMPLOYEE', {
          originalName: 'virus.exe',
          mimeType: 'application/x-msdownload',
          fileSizeBytes: 1024,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject file sizes exceeding 25 MB limit', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({ id: 'task_1', deletedAt: null });

      await expect(
        fixture.taskAttachmentService.addAttachment('task_1', 'user_1', 'EMPLOYEE', {
          originalName: 'large.zip',
          mimeType: 'application/zip',
          fileSizeBytes: 30_000_000,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject path traversal in originalName', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({ id: 'task_1', deletedAt: null });

      await expect(
        fixture.taskAttachmentService.addAttachment('task_1', 'user_1', 'EMPLOYEE', {
          originalName: '../../etc/passwd',
          mimeType: 'text/plain',
          fileSizeBytes: 100,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should accept valid PDF attachment and store safely', async () => {
      fixture.prismaMock.task.findFirst.mockResolvedValue({ id: 'task_1', deletedAt: null });
      fixture.prismaMock.media.create.mockResolvedValue({
        id: 'med_1',
        originalName: 'spec.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: BigInt(5000),
        fileUrl: 'https://storage.slashcrm.internal/spec.pdf',
      });
      fixture.prismaMock.mediaAttachment.create.mockResolvedValue({
        id: 'att_1',
        mediaId: 'med_1',
        collection: 'attachments',
      });

      const res = await fixture.taskAttachmentService.addAttachment('task_1', 'user_1', 'EMPLOYEE', {
        originalName: 'spec.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 5000,
        fileUrl: 'https://storage.slashcrm.internal/spec.pdf',
      });

      expect(res.success).toBe(true);
      expect(res.data.originalName).toBe('spec.pdf');
      expect(res.data.fileSizeBytes).toBe(5000);
    });
  });
});
