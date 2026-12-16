import { BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { FORBIDDEN_EXTENSIONS } from '../../constants/media-file-policy.constants';

const MAX_ARCHIVE_ENTRIES = 500;
const MAX_UNCOMPRESSED_SIZE_BYTES = 52_428_800; // 50 MB
const MAX_OVERALL_RATIO = 10.0;
const MAX_ENTRY_RATIO = 20.0;
const MAX_CENTRAL_DIRECTORY_SIZE = 2 * 1024 * 1024; // 2 MB

/**
   * Hardened in-memory Central Directory parser for ZIP and OpenXML archives.
   * Never extracts file contents to disk.
   */
export function validateZipArchiveHardened(
    filePath: string,
    fileSizeBytes: number,
    _isOffice: boolean,
  ): void {
    const fd = fs.openSync(filePath, 'r');
    try {
      if (fileSizeBytes < 22) {
        throw new BadRequestException('Malformed or incomplete ZIP archive (size < 22 bytes).');
      }

      // 1. Locate End of Central Directory (EOCD) from the last 65,557 bytes
      const searchLen = Math.min(fileSizeBytes, 65557);
      const searchBuf = Buffer.alloc(searchLen);
      fs.readSync(fd, searchBuf, 0, searchLen, fileSizeBytes - searchLen);

      let eocdOffset = -1;
      for (let i = searchLen - 22; i >= 0; i--) {
        if (
          searchBuf[i] === 0x50 &&
          searchBuf[i + 1] === 0x4b &&
          searchBuf[i + 2] === 0x05 &&
          searchBuf[i + 3] === 0x06
        ) {
          eocdOffset = fileSizeBytes - searchLen + i;
          break;
        }
      }

      if (eocdOffset === -1) {
        throw new BadRequestException('Archive End of Central Directory (EOCD) not found.');
      }

      // Check for ZIP64 locator (0x07064b50) in tail buffer
      for (let i = 0; i < searchLen - 4; i++) {
        if (
          searchBuf[i] === 0x50 &&
          searchBuf[i + 1] === 0x4b &&
          searchBuf[i + 2] === 0x06 &&
          searchBuf[i + 3] === 0x07
        ) {
          throw new BadRequestException('ZIP64 archive format is prohibited for security.');
        }
      }

      // Read EOCD record (22 bytes)
      const eocdRecord = Buffer.alloc(22);
      fs.readSync(fd, eocdRecord, 0, 22, eocdOffset);

      const diskNumber = eocdRecord.readUInt16LE(4);
      const startDisk = eocdRecord.readUInt16LE(6);
      const entriesOnDisk = eocdRecord.readUInt16LE(8);
      const totalEntries = eocdRecord.readUInt16LE(10);
      const cdSize = eocdRecord.readUInt32LE(12);
      const cdOffset = eocdRecord.readUInt32LE(16);

      // Multi-disk check
      if (diskNumber !== 0 || startDisk !== 0 || entriesOnDisk !== totalEntries) {
        throw new BadRequestException('Multi-disk spanned ZIP archives are prohibited.');
      }

      // ZIP64 overflow indicator checks
      if (
        totalEntries === 0xffff ||
        cdSize === 0xffffffff ||
        cdOffset === 0xffffffff
      ) {
        throw new BadRequestException('ZIP64 archive format is prohibited for security.');
      }

      // Entry count ceiling
      if (totalEntries > MAX_ARCHIVE_ENTRIES) {
        throw new BadRequestException(
          `Archive contains ${totalEntries} entries, exceeding maximum allowed of ${MAX_ARCHIVE_ENTRIES}.`,
        );
      }

      // Central Directory size ceiling
      if (cdSize > MAX_CENTRAL_DIRECTORY_SIZE) {
        throw new BadRequestException(
          `Central Directory size (${cdSize} bytes) exceeds maximum allowable 2 MB.`,
        );
      }

      // Boundary verification
      if (cdOffset + cdSize > eocdOffset || cdOffset < 0) {
        throw new BadRequestException('Malformed archive: Central Directory overlaps or points outside bounds.');
      }

      // Read Central Directory into memory
      const cdBuffer = Buffer.alloc(cdSize);
      fs.readSync(fd, cdBuffer, 0, cdSize, cdOffset);

      let offset = 0;
      let totalUncompressedSize = 0;
      const seenEntryNames = new Set<string>();

      for (let i = 0; i < totalEntries; i++) {
        if (offset + 46 > cdSize) {
          throw new BadRequestException('Malformed Central Directory header: unexpected EOF.');
        }

        const sig = cdBuffer.readUInt32LE(offset);
        if (sig !== 0x02014b50) {
          throw new BadRequestException(`Malformed Central Directory: invalid signature 0x${sig.toString(16)}.`);
        }

        const gpFlag = cdBuffer.readUInt16LE(offset + 8);
        const compressionMethod = cdBuffer.readUInt16LE(offset + 10);
        const compressedSize = cdBuffer.readUInt32LE(offset + 20);
        const uncompressedSize = cdBuffer.readUInt32LE(offset + 24);
        const fileNameLength = cdBuffer.readUInt16LE(offset + 28);
        const extraFieldLength = cdBuffer.readUInt16LE(offset + 30);
        const fileCommentLength = cdBuffer.readUInt16LE(offset + 32);
        const externalFileAttributes = cdBuffer.readUInt32LE(offset + 38);
        const localHeaderOffset = cdBuffer.readUInt32LE(offset + 42);

        // Bit 0 = Encrypted / Password-protected
        if ((gpFlag & 0x0001) !== 0) {
          throw new BadRequestException('Password-protected or encrypted archives are strictly prohibited.');
        }

        // Check symlinks in external attributes (Unix mode: upper 16 bits, S_IFLNK = 0o120000)
        const unixMode = (externalFileAttributes >>> 16) & 0o170000;
        if (unixMode === 0o120000) {
          throw new BadRequestException('Archives containing symbolic links are strictly prohibited.');
        }

        // Read and sanitize entry filename
        const nameStart = offset + 46;
        if (nameStart + fileNameLength > cdSize) {
          throw new BadRequestException('Malformed entry filename in Central Directory.');
        }

        const rawName = cdBuffer.subarray(nameStart, nameStart + fileNameLength).toString('utf8');
        const normalizedName = rawName.replace(/\\/g, '/');

        // Path traversal / control characters
        if (
          normalizedName.includes('../') ||
          normalizedName.includes('..\\') ||
          normalizedName.startsWith('/') ||
          normalizedName.includes('\0') ||
          normalizedName.includes(':')
        ) {
          throw new BadRequestException(`Archive entry '${rawName}' contains illegal traversal characters.`);
        }

        // Duplicate entry check
        if (seenEntryNames.has(normalizedName)) {
          throw new BadRequestException(`Archive contains duplicate entry '${rawName}', which is prohibited.`);
        }
        seenEntryNames.add(normalizedName);

        // Dangerous executable extensions inside archives
        const entryExt = path.extname(normalizedName).toLowerCase();
        if (FORBIDDEN_EXTENSIONS.has(entryExt)) {
          throw new BadRequestException(
            `Archive contains prohibited executable or macro file '${rawName}'.`,
          );
        }

        // Office OpenXML Macro & Script detection
        const lowerName = normalizedName.toLowerCase();
        if (
          lowerName.includes('vbaproject.bin') ||
          lowerName.includes('vbaprojectsignature.bin') ||
          lowerName.includes('word/vbadata.xml') ||
          lowerName.includes('xl/vbadata.xml') ||
          lowerName.includes('macroenabled')
        ) {
          throw new BadRequestException('Macro-enabled components detected inside document. Prohibited.');
        }

        // Single entry compression ratio check (anti-zip bomb)
        if (compressedSize > 0 && uncompressedSize > 100 * 1024) {
          const entryRatio = uncompressedSize / compressedSize;
          if (entryRatio > MAX_ENTRY_RATIO) {
            throw new BadRequestException(
              `Archive entry '${rawName}' has suspicious compression ratio (${entryRatio.toFixed(1)}:1).`,
            );
          }
        }

        // Cumulative uncompressed size ceiling
        totalUncompressedSize += uncompressedSize;
        if (totalUncompressedSize > MAX_UNCOMPRESSED_SIZE_BYTES) {
          throw new BadRequestException(
            `Total archive uncompressed size exceeds maximum allowed limit of 50 MB.`,
          );
        }

        // Validate Local File Header consistency (anti-evasion)
        const lfhBuf = Buffer.alloc(30);
        fs.readSync(fd, lfhBuf, 0, 30, localHeaderOffset);
        const lfhSig = lfhBuf.readUInt32LE(0);
        if (lfhSig !== 0x04034b50) {
          throw new BadRequestException(`Archive structure mismatch: Local Header signature invalid for '${rawName}'.`);
        }
        const lfhCompression = lfhBuf.readUInt16LE(8);
        const lfhNameLen = lfhBuf.readUInt16LE(26);

        if (lfhCompression !== compressionMethod || lfhNameLen !== fileNameLength) {
          throw new BadRequestException(
            `Archive anomaly: Local Header mismatch with Central Directory for entry '${rawName}'.`,
          );
        }

        // Advance to next Central Directory entry
        offset += 46 + fileNameLength + extraFieldLength + fileCommentLength;
      }

      // Check overall archive compression ratio
      if (fileSizeBytes > 0) {
        const overallRatio = totalUncompressedSize / fileSizeBytes;
        if (overallRatio > MAX_OVERALL_RATIO) {
          throw new BadRequestException(
            `Overall archive compression ratio (${overallRatio.toFixed(1)}:1) exceeds maximum 10:1 limit.`,
          );
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  }
