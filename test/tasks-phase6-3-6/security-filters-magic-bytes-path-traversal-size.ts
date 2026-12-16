import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';

import type { Fixture } from './fixture';

export function registerSecurityFiltersMagicBytesPathTraversalSize(fixture: Fixture) {
  describe('2. Security Filters: Magic Bytes, Path Traversal & Size Limits', () => {
    it('Scenario 5: Spoofed file (EXE renamed to .pdf) is rejected (400 Bad Request)', async () => {
      const fakePdf = path.join(fixture.tmpFixturesDir, 'fake.pdf');
      fs.writeFileSync(fakePdf, Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff'));

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', fakePdf)
        .expect(400);

      expect(res.body.message).toContain('File signature does not match');
    });

    it('Scenario 6: Path traversal in uploaded filename is rejected (400 Bad Request)', async () => {
      const goodPng = path.join(fixture.tmpFixturesDir, 'traversal.png');
      fs.writeFileSync(
        goodPng,
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]),
      );

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', goodPng)
        .field('originalName', '../../etc/shadow.png')
        .expect(400);

      expect(res.body.message).toContain('path traversal');
    });

    it('Scenario 7: SVG with embedded script is rejected (400 Bad Request)', async () => {
      const badSvg = path.join(fixture.tmpFixturesDir, 'xss.svg');
      fs.writeFileSync(badSvg, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', badSvg)
        .expect(400);

      expect(res.body.message).toContain('prohibited active scripts');
    });
  });
}
