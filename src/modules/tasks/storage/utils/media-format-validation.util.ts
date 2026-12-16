import { BadRequestException } from '@nestjs/common';
import * as fs from 'fs';

/**
   * Inspects magic bytes at the beginning of the file.
   */
export function validateMagicBytes(filePath: string, claimedMime: string, ext: string): string {
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(4096);
    const bytesRead = fs.readSync(fd, header, 0, 4096, 0);
    fs.closeSync(fd);

    if (bytesRead < 4) {
      throw new BadRequestException('File is too small or empty.');
    }

    // PDF: %PDF-
    if (header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46) {
      return 'application/pdf';
    }

    // PNG: \x89PNG\r\n\x1a\n
    if (
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a
    ) {
      return 'image/png';
    }

    // JPEG: FF D8 FF
    if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
      return 'image/jpeg';
    }

    // GIF: GIF87a or GIF89a
    if (
      header[0] === 0x47 &&
      header[1] === 0x49 &&
      header[2] === 0x46 &&
      header[3] === 0x38 &&
      (header[4] === 0x37 || header[4] === 0x39) &&
      header[5] === 0x61
    ) {
      return 'image/gif';
    }

    // WebP: RIFF....WEBP
    if (
      header[0] === 0x52 &&
      header[1] === 0x49 &&
      header[2] === 0x46 &&
      header[3] === 0x46 &&
      header[8] === 0x57 &&
      header[9] === 0x45 &&
      header[10] === 0x42 &&
      header[11] === 0x50
    ) {
      return 'image/webp';
    }

    // ZIP / OpenXML: PK\x03\x04
    if (header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04) {
      if (ext === '.docx') {
        return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      }
      if (ext === '.xlsx') {
        return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      }
      return 'application/zip';
    }

    // GZIP: 1F 8B
    if (header[0] === 0x1f && header[1] === 0x8b) {
      return 'application/gzip';
    }

    // OLE Compound Document: D0 CF 11 E0 A1 B1 1A E1 (.doc, .xls)
    if (
      header[0] === 0xd0 &&
      header[1] === 0xcf &&
      header[2] === 0x11 &&
      header[3] === 0xe0 &&
      header[4] === 0xa1 &&
      header[5] === 0xb1 &&
      header[6] === 0x1a &&
      header[7] === 0xe1
    ) {
      if (ext === '.xls') return 'application/vnd.ms-excel';
      return 'application/msword';
    }

    // TAR: check offset 257 for 'ustar'
    if (bytesRead >= 262) {
      const ustar = header.subarray(257, 262).toString('ascii');
      if (ustar === 'ustar') {
        return 'application/x-tar';
      }
    }

    // Text-based: SVG, JSON, CSV, Markdown, Plain Text
    const slice = header.subarray(0, bytesRead);
    const textSample = slice.toString('utf8');

    // SVG: contains <svg
    if (
      (textSample.includes('<svg') || textSample.includes('<?xml')) &&
      (ext === '.svg' || claimedMime === 'image/svg+xml')
    ) {
      if (textSample.includes('<svg')) {
        return 'image/svg+xml';
      }
    }

    // JSON
    if (ext === '.json') {
      try {
        JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return 'application/json';
      } catch {
        throw new BadRequestException('Malformed JSON file content.');
      }
    }

    // Plain text / CSV / Markdown (no null bytes)
    let hasNull = false;
    for (let i = 0; i < bytesRead; i++) {
      if (header[i] === 0x00) {
        hasNull = true;
        break;
      }
    }

    if (!hasNull) {
      if (ext === '.csv') return 'text/csv';
      if (ext === '.md') return 'text/markdown';
      if (ext === '.txt') return 'text/plain';
    }

    // If file claims an allowed MIME but signature didn't match
    throw new BadRequestException(
      `File signature does not match allowed MIME types. Spoofed or unsupported file format rejected.`,
    );
  }

/**
   * Scans legacy OLE Compound Document (.doc / .xls) for macros.
   */
export function validateOleDocument(filePath: string): void {
    const content = fs.readFileSync(filePath);
    const asString = content.toString('binary');

    // Signatures for VBA project streams in OLE
    if (
      asString.includes('VBA') ||
      asString.includes('_VBA_PROJECT') ||
      asString.includes('Macros') ||
      asString.includes('ThisDocument')
    ) {
      // Check if it's an actual VBA storage stream
      if (content.includes(Buffer.from('VBA', 'ascii')) && content.includes(Buffer.from('dir', 'ascii'))) {
        throw new BadRequestException('Legacy Word/Excel document contains embedded VBA macros. Prohibited.');
      }
    }
  }

/**
   * Sanitizes and validates SVG file content to prevent Cross-Site Scripting (XSS).
   */
export function validateSvgContent(filePath: string): void {
    const content = fs.readFileSync(filePath, 'utf8');
    const lower = content.toLowerCase();

    // Dangerous SVG elements and attributes
    const forbiddenPatterns = [
      /<script\b/i,
      /javascript:/i,
      /data:text\/html/i,
      /onload\s*=/i,
      /onerror\s*=/i,
      /onclick\s*=/i,
      /onmouseover\s*=/i,
      /<iframe\b/i,
      /<object\b/i,
      /<embed\b/i,
      /<!entity/i,
      /system\s+["']/i,
    ];

    for (const pattern of forbiddenPatterns) {
      if (pattern.test(lower)) {
        throw new BadRequestException('SVG file contains prohibited active scripts or external entity references.');
      }
    }
  }
