import * as crypto from 'crypto';
import * as fs from 'fs';
import * as net from 'net';
import * as path from 'path';
import request from 'supertest';
import { MediaScanStatus } from '../../src/generated/prisma/client';

import type { Fixture } from './fixture';

export function registerMultipartBinaryUploadLocalFilesystemStorage(fixture: Fixture) {
  describe('1. Multipart Binary Upload & Local Filesystem Storage', () => {
    let uploadedAttachmentId: string;
    let uploadedMediaId: string;
    const testPngContent = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
      0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
      0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
      0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ]);

    it('Scenario 1: Real multipart binary upload writes to disk and stores checksumSha256', async () => {
      const fixturePath = path.join(fixture.tmpFixturesDir, 'sample_spec.png');
      fs.writeFileSync(fixturePath, testPngContent);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', fixturePath)
        .field('collection', 'deliverables')
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.mediaId).toBeDefined();
      expect(res.body.data.mimeType).toBe('image/png');
      expect(res.body.data.scanStatus).toBe(MediaScanStatus.PENDING); // ClamAV disabled in default test env

      uploadedAttachmentId = res.body.data.id;
      uploadedMediaId = res.body.data.mediaId;
      fixture.createdMediaIds.push(uploadedMediaId);

      // Verify database record has SHA-256 and PENDING scanStatus
      const media = await fixture.prisma.media.findUniqueOrThrow({
        where: { id: uploadedMediaId },
      });
      expect(media.scanStatus).toBe(MediaScanStatus.PENDING);
      expect(media.checksumSha256).toBeDefined();
      expect(media.checksumSha256).toBe(
        crypto.createHash('sha256').update(testPngContent).digest('hex'),
      );

      // Verify physical storage on local disk
      const physicalFilePath = path.resolve(fixture.storageDir, media.storageKey);
      expect(fs.existsSync(physicalFilePath)).toBe(true);
      const diskBytes = fs.readFileSync(physicalFilePath);
      expect(diskBytes.equals(testPngContent)).toBe(true);

      // Verify spool directory has no leftover temp files
      const spoolDir = path.join(fixture.storageDir, '.tmp_spool');
      const spoolFiles = fs.readdirSync(spoolDir);
      expect(spoolFiles.length).toBe(0);
    });

    it('Scenario 2: Unscanned attachment (PENDING) is locked from download and preview (423 Locked)', async () => {
      // Download attempt
      const downRes = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.testTaskId}/attachments/${uploadedAttachmentId}/download`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(423);

      expect(downRes.body.message).toContain('malware scan has not completed');

      // Preview attempt
      const prevRes = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.testTaskId}/attachments/${uploadedAttachmentId}/preview`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(423);

      expect(prevRes.body.message).toContain('malware scan has not completed');
    });

    it('Scenario 2b: Attachments in SCANNING, FAILED, INFECTED, and QUARANTINED are blocked from download and preview', async () => {
      const nonCleanStatuses = [
        MediaScanStatus.SCANNING,
        MediaScanStatus.FAILED,
        MediaScanStatus.INFECTED,
        MediaScanStatus.QUARANTINED,
      ];

      for (const st of nonCleanStatuses) {
        await fixture.prisma.media.update({
          where: { id: uploadedMediaId },
          data: { scanStatus: st },
        });

        const downRes = await request(fixture.app.getHttpServer())
          .get(`/api/tasks/${fixture.testTaskId}/attachments/${uploadedAttachmentId}/download`)
          .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`);

        expect([403, 423]).toContain(downRes.status);

        const prevRes = await request(fixture.app.getHttpServer())
          .get(`/api/tasks/${fixture.testTaskId}/attachments/${uploadedAttachmentId}/preview`)
          .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`);

        expect([403, 423]).toContain(prevRes.status);
      }

      // Reset back to PENDING for subsequent tests
      await fixture.prisma.media.update({
        where: { id: uploadedMediaId },
        data: { scanStatus: MediaScanStatus.PENDING },
      });
    });

    it('Scenario 3: Authorized rescan releases file to CLEAN and enables download/preview', async () => {
      // Start a mock ClamAV server that waits for streamed chunks and confirms "stream: OK"
      const mockPort = 33189;
      const mockClamServer = net.createServer((socket) => {
        let streamClosed = false;
        socket.on('data', (chunk) => {
          if (!streamClosed && chunk.includes(Buffer.alloc(4))) {
            streamClosed = true;
            socket.write('stream: OK\0');
            socket.end();
          }
        });
      });
      await new Promise<void>((resolve) => mockClamServer.listen(mockPort, resolve));

      // Temporarily set env to connect to mock ClamAV
      process.env.CLAMAV_ENABLED = 'true';
      process.env.CLAMAV_PORT = String(mockPort);

      try {
        const rescanRes = await request(fixture.app.getHttpServer())
          .post(`/api/tasks/${fixture.testTaskId}/attachments/${uploadedAttachmentId}/rescan`)
          .set('Authorization', `Bearer ${fixture.managerDeptAToken}`)
          .expect(200);

        expect(rescanRes.body.success).toBe(true);
        expect(rescanRes.body.data.scanStatus).toBe(MediaScanStatus.CLEAN);

        // Verify database is now CLEAN
        const media = await fixture.prisma.media.findUniqueOrThrow({ where: { id: uploadedMediaId } });
        expect(media.scanStatus).toBe(MediaScanStatus.CLEAN);

        // Now download succeeds (200 OK) with matching bytes and headers
        const downRes = await request(fixture.app.getHttpServer())
          .get(`/api/tasks/${fixture.testTaskId}/attachments/${uploadedAttachmentId}/download`)
          .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
          .expect(200);

        expect(downRes.headers['content-type']).toBe('image/png');
        expect(downRes.headers['content-disposition']).toContain('attachment');
        expect(downRes.headers['x-content-type-options']).toBe('nosniff');
        expect(downRes.body).toEqual(testPngContent);

        // Now preview succeeds (200 OK) with inline disposition and CSP
        const prevRes = await request(fixture.app.getHttpServer())
          .get(`/api/tasks/${fixture.testTaskId}/attachments/${uploadedAttachmentId}/preview`)
          .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
          .expect(200);

        expect(prevRes.headers['content-disposition']).toContain('inline');
        expect(prevRes.headers['content-security-policy']).toContain("default-src 'none'");
      } finally {
        process.env.CLAMAV_ENABLED = 'false';
        mockClamServer.close();
      }
    });

    it('Scenario 4: Previewing non-previewable format (.zip) returns 400 Bad Request', async () => {
      // Create and upload a valid zip
      const zipBuffer = fixture.buildTestZipBuffer([{ name: 'code.txt', content: 'print(1)' }]);
      const zipFixture = path.join(fixture.tmpFixturesDir, 'code.zip');
      fs.writeFileSync(zipFixture, zipBuffer);

      const upRes = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', zipFixture)
        .expect(201);

      const zipAttId = upRes.body.data.id;
      fixture.createdMediaIds.push(upRes.body.data.mediaId);

      // Force status to CLEAN directly in DB for testing format check
      await fixture.prisma.media.update({
        where: { id: upRes.body.data.mediaId },
        data: { scanStatus: MediaScanStatus.CLEAN },
      });

      const prevRes = await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.testTaskId}/attachments/${zipAttId}/preview`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .expect(400);

      expect(prevRes.body.message).toContain('Inline preview is not supported');
    });
  });
}
