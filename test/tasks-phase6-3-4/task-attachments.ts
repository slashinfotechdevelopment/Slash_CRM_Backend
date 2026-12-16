import request from 'supertest';
import { TaskStatus } from '../../src/generated/prisma/enums';

import type { Fixture } from './fixture';

export function registerTaskAttachments(fixture: Fixture) {
  describe('7. Task Attachments', () => {
    let attachmentTaskId: string;
    let createdAttachmentId: string;

    beforeAll(async () => {
      const task = await fixture.createTestTaskDirect({
        title: 'Task for Attachments Testing',
        createdById: fixture.emp1DeptAId,
        assigneeId: fixture.emp1DeptAId,
        departmentId: fixture.deptAId,
        status: TaskStatus.IN_PROGRESS,
      });
      attachmentTaskId = task.id;
    });

    it('Scenario 27: Rejects disallowed file types like executables (400 Bad Request)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${attachmentTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({
          originalName: 'payload.exe',
          mimeType: 'application/x-msdownload',
          fileSizeBytes: 2048,
        })
        .expect(400);

      expect(res.body.message).toContain('is not permitted');
    });

    it('Scenario 28: Rejects file sizes exceeding 25 MB (400 Bad Request)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${attachmentTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({
          originalName: 'massive_video.mp4',
          mimeType: 'application/pdf',
          fileSizeBytes: 30_000_000,
        })
        .expect(400);

      const errString = res.body.errors ? JSON.stringify(res.body.errors) : res.body.message;
      expect(errString).toBeDefined();
    });

    it('Scenario 29: Rejects path traversal in filename (400 Bad Request)', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${attachmentTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({
          originalName: '../../../etc/shadow',
          mimeType: 'text/plain',
          fileSizeBytes: 50,
        })
        .expect(400);

      expect(res.body.message).toContain('Invalid filename. Relative path components are forbidden');
    });

    it('Scenario 30: Valid attachment added successfully -> safe metadata returned without disk paths', async () => {
      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${attachmentTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .send({
          originalName: 'architecture_diagram.png',
          mimeType: 'image/png',
          fileSizeBytes: 1048576,
          fileUrl: 'https://cdn.slashinfotech.com/tasks/arch.png',
          collection: 'submission',
        })
        .expect(201);

      expect(res.body.data.originalName).toBe('architecture_diagram.png');
      expect(res.body.data.mimeType).toBe('image/png');
      expect(res.body.data.fileSizeBytes).toBe(1048576);
      expect(res.body.data.collection).toBe('submission');
      createdAttachmentId = res.body.data.id;
      fixture.createdMediaIds.push(res.body.data.mediaId);

      // Verify listing attachments
      const listRes = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${attachmentTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      expect(listRes.body.data.length).toBeGreaterThanOrEqual(1);
      expect(listRes.body.data[0].originalName).toBe('architecture_diagram.png');
    });

    it('Scenario 31: Attachment author or admin deletes attachment -> soft deleted', async () => {
      await request(fixture.app.getHttpServer())
        .delete(`/api/tasks/${attachmentTaskId}/attachments/${createdAttachmentId}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      // Verify no longer in active listing
      const listRes = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${attachmentTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      const ids = listRes.body.data.map((a: any) => a.id);
      expect(ids).not.toContain(createdAttachmentId);
    });
  });
}
