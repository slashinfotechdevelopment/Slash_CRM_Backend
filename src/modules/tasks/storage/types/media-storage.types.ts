import { MediaScanStatus } from '../../../../generated/prisma/client';

export interface BinaryAttachmentResult {
  id: string;
  mediaId: string;
  originalName: string;
  mimeType: string;
  fileSizeBytes: number;
  scanStatus: MediaScanStatus;
  scanDetails: string | null;
  collection: string;
  createdAt: Date;
}

export interface StreamDownloadResult {
  stream: NodeJS.ReadableStream;
  originalName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string | null;
}

export interface StreamPreviewResult extends StreamDownloadResult {
  contentDisposition: 'inline' | 'attachment';
  contentSecurityPolicy: string;
}
