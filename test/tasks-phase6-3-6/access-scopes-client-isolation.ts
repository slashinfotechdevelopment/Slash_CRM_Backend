import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import { MediaScanStatus } from '../../src/generated/prisma/client';

import type { Fixture } from './fixture';

export function registerAccessScopesClientIsolation(fixture: Fixture) {
  describe('6. Access Scopes & Client Isolation', () => {
    let cleanAttId: string;

    beforeAll(async () => {
      const pdfFile = path.join(fixture.tmpFixturesDir, 'scope_test.pdf');
      fs.writeFileSync(pdfFile, '%PDF-1.4\nScope test');

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', pdfFile);

      cleanAttId = res.body.data.id;
      fixture.createdMediaIds.push(res.body.data.mediaId);

      await fixture.prisma.media.update({
        where: { id: res.body.data.mediaId },
        data: { scanStatus: MediaScanStatus.CLEAN },
      });
    });

    it('Scenario 19: retired CLIENT sessions are rejected with 401 Unauthorized across all attachment endpoints', async () => {
      // Upload
      await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .send({ originalName: 'doc.pdf', mimeType: 'application/pdf', fileSizeBytes: 100 })
        .expect(401);

      // List
      await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .expect(401);

      // Download
      await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.testTaskId}/attachments/${cleanAttId}/download`)
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .expect(401);

      // Preview
      await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.testTaskId}/attachments/${cleanAttId}/preview`)
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .expect(401);

      // Delete
      await request(fixture.app.getHttpServer())
        .delete(`/api/tasks/${fixture.testTaskId}/attachments/${cleanAttId}`)
        .set('Authorization', `Bearer ${fixture.clientToken}`)
        .expect(401);
    });

    it('Scenario 20: Cross-task IDOR - Requesting attachment of Task A via Task B URL returns 404 Not Found', async () => {
      await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.testTaskDeptBId}/attachments/${cleanAttId}/download`)
        .set('Authorization', `Bearer ${fixture.superAdminToken}`)
        .expect(404);
    });

    it('Scenario 21: Department isolation - Manager in Dept B cannot download attachment from Dept A task (404 Not Found)', async () => {
      await request(fixture.app.getHttpServer())
        .get(`/api/tasks/${fixture.testTaskId}/attachments/${cleanAttId}/download`)
        .set('Authorization', `Bearer ${fixture.managerDeptBToken}`)
        .expect(404);
    });
  });
}
