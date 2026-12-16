import { BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { tmpdir } from 'node:os';
import { MediaFileValidation } from './utils/media-file-validation.util';

describe('FileValidationUtils (Unit Tests)', () => {
  let tmpDir: string;

  beforeAll(() => { tmpDir = fs.mkdtempSync(path.join(tmpdir(), 'slash-media-validation-')); });

  afterAll(async () => {
    if (fs.existsSync(tmpDir)) {
      await fs.promises.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('should reject prohibited extensions (.exe, .bat, .dll, .docm, .xlsm)', async () => {
    const filePath = path.join(tmpDir, 'test.exe');
    fs.writeFileSync(filePath, Buffer.from('MZ\x90\x00'));

    await expect(
      MediaFileValidation.validateFile(filePath, 'malicious.exe', 'application/octet-stream', 4),
    ).rejects.toThrow(BadRequestException);

    await expect(
      MediaFileValidation.validateFile(filePath, 'macro.docm', 'application/vnd.ms-word', 4),
    ).rejects.toThrow(BadRequestException);
  });

  it('should validate genuine PDF and PNG files by magic bytes', async () => {
    const pdfPath = path.join(tmpDir, 'valid.pdf');
    fs.writeFileSync(pdfPath, Buffer.from('%PDF-1.7\nSample content'));

    const pdfRes = await MediaFileValidation.validateFile(
      pdfPath,
      'valid.pdf',
      'application/pdf',
      24,
    );
    expect(pdfRes.valid).toBe(true);
    expect(pdfRes.detectedMime).toBe('application/pdf');

    const pngPath = path.join(tmpDir, 'valid.png');
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    fs.writeFileSync(pngPath, pngHeader);

    const pngRes = await MediaFileValidation.validateFile(
      pngPath,
      'valid.png',
      'image/png',
      10,
    );
    expect(pngRes.valid).toBe(true);
    expect(pngRes.detectedMime).toBe('image/png');
  });

  it('should reject spoofed extension (e.g. Windows executable disguised as PDF)', async () => {
    const spoofedPath = path.join(tmpDir, 'spoofed.pdf');
    fs.writeFileSync(spoofedPath, Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff'));

    await expect(
      MediaFileValidation.validateFile(spoofedPath, 'document.pdf', 'application/pdf', 14),
    ).rejects.toThrow(BadRequestException);
  });

  it('should validate clean SVG and reject SVG containing scripts or XSS vectors', async () => {
    const cleanSvgPath = path.join(tmpDir, 'clean.svg');
    fs.writeFileSync(cleanSvgPath, '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');

    const cleanRes = await MediaFileValidation.validateFile(
      cleanSvgPath,
      'vector.svg',
      'image/svg+xml',
      78,
    );
    expect(cleanRes.valid).toBe(true);
    expect(cleanRes.detectedMime).toBe('image/svg+xml');

    // XSS with script tag
    const xssSvgPath = path.join(tmpDir, 'xss.svg');
    fs.writeFileSync(xssSvgPath, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

    await expect(
      MediaFileValidation.validateFile(xssSvgPath, 'xss.svg', 'image/svg+xml', 70),
    ).rejects.toThrow(BadRequestException);

    // XSS with onload event handler
    const eventSvgPath = path.join(tmpDir, 'event.svg');
    fs.writeFileSync(eventSvgPath, '<svg onload="alert(document.cookie)"></svg>');

    await expect(
      MediaFileValidation.validateFile(eventSvgPath, 'event.svg', 'image/svg+xml', 45),
    ).rejects.toThrow(BadRequestException);
  });
});
