import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import { MediaScanStatus, MediaStatus } from '../../src/generated/prisma/client';

import type { Fixture } from './fixture';

export function registerConcurrencyProtectionRescanStateMachine(fixture: Fixture) {
  describe('5. Concurrency Protection & Rescan State Machine', () => {
    let rescanAttId: string;
    let rescanMediaId: string;

    beforeAll(async () => {
      const pdfFile = path.join(fixture.tmpFixturesDir, 'concurrency.pdf');
      fs.writeFileSync(pdfFile, '%PDF-1.4\nConcurrency test content');

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', pdfFile);

      rescanAttId = res.body.data.id;
      rescanMediaId = res.body.data.mediaId;
      fixture.createdMediaIds.push(rescanMediaId);
    });

    it('Scenario 16: Two concurrent rescan calls serialize via SCANNING lock -> one returns 409 Conflict', async () => {
      // Set status to SCANNING manually to simulate in-flight scan
      await fixture.prisma.media.update({
        where: { id: rescanMediaId },
        data: { scanStatus: MediaScanStatus.SCANNING },
      });

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments/${rescanAttId}/rescan`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(409);

      expect(res.body.message).toContain('currently undergoing a scan');

      // Reset to PENDING
      await fixture.prisma.media.update({
        where: { id: rescanMediaId },
        data: { scanStatus: MediaScanStatus.PENDING },
      });
    });

    it('Scenario 17: Rescan fails with 400 Bad Request if file on disk was tampered with (SHA-256 mismatch)', async () => {
      const media = await fixture.prisma.media.findUniqueOrThrow({ where: { id: rescanMediaId } });
      const physicalPath = path.resolve(fixture.storageDir, media.storageKey);

      // Tamper with physical file
      fs.appendFileSync(physicalPath, '\nTAMPERED_BYTES');

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments/${rescanAttId}/rescan`)
        .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
        .expect(400);

      expect(res.body.message).toContain('File integrity verification failed');

      const updated = await fixture.prisma.media.findUniqueOrThrow({ where: { id: rescanMediaId } });
      expect(updated.scanStatus).toBe(MediaScanStatus.FAILED);
      expect(updated.status).toBe(MediaStatus.INACTIVE);
    });

    it('Scenario 18: Regular employee without tasks.approve/review cannot trigger rescan (403 Forbidden)', async () => {
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments/${rescanAttId}/rescan`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(403);
    });
  });
}
