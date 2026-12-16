import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';

import type { Fixture } from './fixture';

export function registerHardenedArchiveMacroValidationZeroDiskExtraction(fixture: Fixture) {
  describe('3. Hardened Archive & Macro Validation (Zero Disk Extraction)', () => {
    it('Scenario 8: ZIP with password protection (encrypted bit) is rejected (400 Bad Request)', async () => {
      const encZipBuf = fixture.buildTestZipBuffer([{ name: 'pass.txt', content: '123', gpFlag: 0x0001 }]);
      const encPath = path.join(fixture.tmpFixturesDir, 'enc.zip');
      fs.writeFileSync(encPath, encZipBuf);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', encPath)
        .expect(400);

      expect(res.body.message).toContain('encrypted archives are strictly prohibited');
    });

    it('Scenario 9: ZIP containing executable payload is rejected (400 Bad Request)', async () => {
      const exeZipBuf = fixture.buildTestZipBuffer([{ name: 'installer/setup.exe', content: 'bin' }]);
      const exePath = path.join(fixture.tmpFixturesDir, 'with_exe.zip');
      fs.writeFileSync(exePath, exeZipBuf);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', exePath)
        .expect(400);

      expect(res.body.message).toContain('prohibited executable or macro');
    });

    it('Scenario 10: Word document containing Office macro (vbaProject.bin) is rejected (400 Bad Request)', async () => {
      const macroDocxBuf = fixture.buildTestZipBuffer([{ name: 'word/vbaProject.bin', content: 'VBA code' }]);
      const docxPath = path.join(fixture.tmpFixturesDir, 'infected.docx');
      fs.writeFileSync(docxPath, macroDocxBuf);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', docxPath, 'report.docx')
        .expect(400);

      expect(res.body.message).toContain('Macro-enabled components detected');
    });

    it('Scenario 11: ZIP bomb with excessive ratio is rejected (400 Bad Request)', async () => {
      const bombBuf = fixture.buildTestZipBuffer([
        {
          name: 'bomb.txt',
          content: '0',
          overrideCompressedSize: 500,
          overrideUncompressedSize: 200_000,
        },
      ]);
      const bombPath = path.join(fixture.tmpFixturesDir, 'bomb.zip');
      fs.writeFileSync(bombPath, bombBuf);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', bombPath)
        .expect(400);

      expect(res.body.message).toContain('suspicious compression ratio');
    });

    it('Scenario 12: ZIP containing duplicate entries is rejected (400 Bad Request)', async () => {
      const dupBuf = fixture.buildTestZipBuffer([
        { name: 'entry.txt', content: 'A' },
        { name: 'entry.txt', content: 'B' },
      ]);
      const dupPath = path.join(fixture.tmpFixturesDir, 'dup.zip');
      fs.writeFileSync(dupPath, dupBuf);

      const res = await request(fixture.app.getHttpServer())
        .post(`/api/tasks/${fixture.testTaskId}/attachments`)
        .set('Authorization', `Bearer ${fixture.emp1DeptAToken}`)
        .attach('file', dupPath)
        .expect(400);

      expect(res.body.message).toContain('duplicate entry');
    });
  });
}
