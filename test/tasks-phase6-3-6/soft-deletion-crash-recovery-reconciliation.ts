import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import { MediaScanStatus, MediaStatus } from '../../src/generated/prisma/client';

import type { Fixture } from './fixture';

export function registerSoftDeletionCrashRecoveryReconciliation(fixture: Fixture) {
  describe('7. Soft Deletion & Crash Recovery Reconciliation', () => {
    let delAttId: string;
    let delMediaId: string;

    beforeAll(async () => {
      const pdfFile = path.join(fixture.tmpFixturesDir, 'delete_test.pdf');
      fs.writeFileSync(pdfFile, '%PDF-1.4\nDelete test content');

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', pdfFile);

      delAttId = res.body.data.id;
      delMediaId = res.body.data.mediaId;
      fixture.createdMediaIds.push(delMediaId);

      await fixture.prisma.media.update({
        where: { id: delMediaId },
        data: { scanStatus: MediaScanStatus.CLEAN },
      });
    });

    it('Scenario 22: Attachment author deletes attachment -> soft deleted and blocked from download (404 Not Found)', async () => {
      await request(fixture.app.getHttpServer())
        .delete(`/api/tasks/${fixture.testTaskId}/attachments/${delAttId}`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(200);

      // Verify DB record
      const media = await fixture.prisma.media.findUniqueOrThrow({ where: { id: delMediaId } });
      expect(media.deletedAt).not.toBeNull();
      expect(media.status).toBe(MediaStatus.INACTIVE);

      const history = await request(fixture.app.getHttpServer())
        .get('/api/tasks/' + fixture.testTaskId + '/history')
        .set('Authorization', 'Bearer ' + fixture.emp1DeptAToken)
        .expect(200);
      expect(history.body.data.activityLogs).toEqual(expect.arrayContaining([
        expect.objectContaining({ action: 'TASK_ATTACHMENT_ADDED' }),
        expect.objectContaining({
          action: 'TASK_ATTACHMENT_REMOVED',
          metadata: expect.objectContaining({ attachmentId: delAttId, mediaId: delMediaId }),
        }),
      ]));
      const audit = await fixture.prisma.auditLog.findFirstOrThrow({
        where: { entityType: 'MEDIA_ATTACHMENT', entityId: delAttId, action: 'DELETE' },
      });
      expect(audit.oldValues).toMatchObject({ mediaId: delMediaId });
      expect(audit.newValues).toEqual({ deleted: true });
      // Subsequent download returns 404
      await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.testTaskId}/attachments/${delAttId}/download`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(404);
    });

    it('Scenario 23: Reconciliation worker sweeps missing physical files and marks DB INACTIVE', async () => {
      // Create a test media entry pointing to a non-existent physical file
      const ghostMedia = await fixture.prisma.media.create({
        data: {
          originalName: 'ghost.pdf',
          storedName: 'ghost_file.pdf',
          storageKey: 'tasks/non_existent_folder/ghost.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 100n,
          mediaType: 'DOCUMENT',
          status: MediaStatus.ACTIVE,
          scanStatus: MediaScanStatus.CLEAN,
        },
      });
      fixture.createdMediaIds.push(ghostMedia.id);

      const reconResult = await fixture.reconciliationService.reconcileStorage();
      expect(reconResult.markedInactiveMissingCount).toBeGreaterThanOrEqual(1);

      const updatedGhost = await fixture.prisma.media.findUniqueOrThrow({ where: { id: ghostMedia.id } });
      expect(updatedGhost.status).toBe(MediaStatus.INACTIVE);
      expect(updatedGhost.scanDetails).toContain('Physical file missing during reconciliation');
    });

    it('Scenario 24: Reconciliation worker moves orphaned storage files (>24h) to .unreconciled/', async () => {
      const taskFolder = path.join(fixture.storageDir, 'tasks', 'recon_orphan_task');
      fs.mkdirSync(taskFolder, { recursive: true });
      const orphanFile = path.join(taskFolder, 'untracked_binary.dat');
      fs.writeFileSync(orphanFile, 'Untracked binary data');

      // Set mtime to 48 hours ago
      const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
      fs.utimesSync(orphanFile, twoDaysAgo, twoDaysAgo);

      const reconResult = await fixture.reconciliationService.reconcileStorage();
      expect(reconResult.quarantinedOrphansCount).toBeGreaterThanOrEqual(1);
      expect(fs.existsSync(orphanFile)).toBe(false);

      const dateStr = new Date().toISOString().split('T')[0];
      const movedFile = path.join(
        fixture.storageDir,
        '.unreconciled',
        dateStr,
        'recon_orphan_task_untracked_binary.dat',
      );
      expect(fs.existsSync(movedFile)).toBe(true);
    });
  });
}
