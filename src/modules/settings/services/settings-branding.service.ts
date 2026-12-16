import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException, StreamableFile } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { extname } from 'node:path';
import type { Media } from '../../../generated/prisma/client';
import { ClamAvScannerService } from '../../tasks/storage/services/clamav-scanner.service';
import { LocalStorageProvider } from '../../tasks/storage/local-storage.provider';
import { MediaFileValidation } from '../../tasks/storage/utils/media-file-validation.util';
import { bad, checkVersion, idText, object, pageNumbers } from '../utils/settings-input.util';
import { settingsPermissions as p } from '../constants/settings-permissions.constants';
import { SettingsStoreService, type Actor } from './settings-store.service';

export interface LogoUpload {
  filename: string; path: string; originalname: string; mimetype: string; size: number;
}

const formats: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const view = (id: string, media: Pick<Media, 'originalName' | 'scanStatus'>) =>
  ({ id, originalName: media.originalName, scanStatus: media.scanStatus });
const eligible = (media: Media) => media.scanStatus === 'CLEAN' && !media.deletedAt &&
  media.status === 'ACTIVE' && media.visibility === 'PRIVATE' && media.storageProvider === 'LOCAL' &&
  Object.values(formats).includes(media.mimeType) && media.storageKey.startsWith('organization/logo/');

@Injectable()
export class SettingsBrandingService {
  constructor(private readonly store: SettingsStoreService, private readonly scanner: ClamAvScannerService,
    private readonly storage: LocalStorageProvider) {}

  private scannerRequired() {
    if (!this.scanner.isEnabled()) throw new ServiceUnavailableException('Logo scanning is unavailable.');
  }

  async authorizeUpload(actor: Actor) {
    await this.store.read(actor, p.brandingManage, async () => this.scannerRequired());
  }

  list(actor: Actor, page: unknown, limit: unknown) {
    const { page: number, size, skip } = pageNumbers(page, limit);
    return this.store.read(actor, p.brandingManage, async tx => {
      const profile = await tx.organizationProfile.findUnique({ where: { id: 1 }, select: { logoId: true, version: true } });
      const rows = await tx.organizationBrandAsset.findMany({ where: { profileId: 1 }, skip, take: size,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], include: { media: { select: { originalName: true, scanStatus: true } } } });
      return { items: rows.map(row => ({ ...view(row.id, row.media), current: row.id === profile?.logoId })),
        total: await tx.organizationBrandAsset.count({ where: { profileId: 1 } }), page: number, limit: size,
        profileVersion: profile?.version ?? 0, scannerEnabled: this.scanner.isEnabled() };
    });
  }

  async upload(actor: Actor, file: LogoUpload | undefined) {
    if (!file || !/^spool_\d+_[a-f0-9]+\.tmp$/.test(file.filename)) bad('logo file');
    const spool = '.tmp_spool/' + file.filename;
    const source = this.storage.resolveSafePath(spool);
    if (source !== file.path) bad('logo file');
    let key: string | undefined;
    try {
      this.scannerRequired();
      const extension = extname(file.originalname).toLowerCase();
      if (!Object.hasOwn(formats, extension) || formats[extension] !== file.mimetype || file.size < 1 || file.size > 5 * 1024 * 1024)
        bad('logo type or size');
      const name = 'organization-logo' + extension;
      const inspected = await MediaFileValidation.validateFile(source, name, file.mimetype, file.size);
      if (!inspected.valid || inspected.detectedMime !== file.mimetype) bad('logo content');
      const scan = await this.scanner.scanFile(source, file.size);
      if (scan.status === 'INFECTED') throw new BadRequestException('The logo failed malware verification.');
      if (scan.status !== 'CLEAN') throw new ServiceUnavailableException('Logo scanning is unavailable.');
      const storedName = randomUUID() + extension;
      key = 'organization/logo/' + storedName;
      const saved = await this.storage.writeStream(key, createReadStream(source));
      if (saved.bytesWritten !== file.size || saved.sha256 !== scan.scannedSha256) bad('logo checksum');
      const storageKey = key;
      return await this.store.write(actor, p.brandingManage, async tx => {
        const asset = await tx.organizationBrandAsset.create({ data: { media: { create: {
          originalName: name, storedName, storageKey, mimeType: file.mimetype, fileSizeBytes: BigInt(file.size),
          mediaType: 'IMAGE', visibility: 'PRIVATE', scanStatus: scan.status, checksumSha256: saved.sha256, uploadedById: actor.sub,
        } } }, include: { media: true } });
        await this.store.audit(tx, actor, 'ORGANIZATION_LOGO', asset.id, 'CREATE', { scanStatus: asset.media.scanStatus });
        return view(asset.id, asset.media);
      });
    } catch (error) {
      if (key) await this.storage.delete(key);
      throw error;
    } finally { await this.storage.delete(spool); }
  }

  private async checkBytes(media: Media) {
    if (!eligible(media) || !media.checksumSha256 || !await this.storage.exists(media.storageKey) ||
        await this.storage.calculateSha256(media.storageKey) !== media.checksumSha256)
      throw new NotFoundException('Verified organization logo is unavailable.');
  }

  async promote(actor: Actor, id: string, input: unknown) {
    const body = object(input, ['version']);
    const asset = await this.store.read(actor, p.brandingManage, tx =>
      tx.organizationBrandAsset.findFirst({ where: { id: idText(id), profileId: 1 }, include: { media: true } }));
    if (!asset) throw new NotFoundException('Organization logo not found.');
    this.scannerRequired();
    await this.checkBytes(asset.media);
    const scan = await this.scanner.scanFile(this.storage.resolveSafePath(asset.media.storageKey), Number(asset.media.fileSizeBytes));
    if (scan.status === 'INFECTED') {
      if (!scan.scannedSha256 || scan.scannedSha256 !== asset.media.checksumSha256) bad('logo checksum');
      await this.recordScan(actor, asset, scan.scannedSha256, scan.status);
      throw new BadRequestException('The logo failed malware verification.');
    }
    if (scan.status !== 'CLEAN') throw new ServiceUnavailableException('Logo scanning is unavailable.');
    if (scan.scannedSha256 !== asset.media.checksumSha256) bad('logo checksum');
    return this.store.write(actor, p.brandingManage, async tx => {
      const profile = await tx.organizationProfile.findUniqueOrThrow({ where: { id: 1 } });
      checkVersion(body.version, profile.version);
      const current = await tx.organizationBrandAsset.findFirst({
        where: { id: asset.id, profileId: 1 }, include: { media: true },
      });
      if (!current || !eligible(current.media) || current.media.checksumSha256 !== scan.scannedSha256)
        throw new ConflictException('The logo changed during verification.');
      await tx.organizationProfile.update({ where: { id: 1 }, data: { logoId: asset.id, version: { increment: 1 } } });
      await this.store.audit(tx, actor, 'ORGANIZATION_LOGO', asset.id, 'UPDATE', { current: true, previous: profile.logoId });
      return { id: asset.id, version: profile.version + 1 };
    });
  }

  async rescan(actor: Actor, id: string) {
    const asset = await this.store.read(actor, p.brandingManage, tx =>
      tx.organizationBrandAsset.findFirst({ where: { id: idText(id), profileId: 1 }, include: { media: true } }));
    if (!asset) throw new NotFoundException('Organization logo not found.');
    this.scannerRequired();
    if (!asset.media.storageKey.startsWith('organization/logo/') || !await this.storage.exists(asset.media.storageKey))
      throw new NotFoundException('Organization logo file not found.');
    const scan = await this.scanner.scanFile(this.storage.resolveSafePath(asset.media.storageKey), Number(asset.media.fileSizeBytes));
    if (!scan.scannedSha256 || scan.scannedSha256 !== asset.media.checksumSha256) bad('logo checksum');
    if (scan.status !== 'CLEAN' && scan.status !== 'INFECTED') throw new ServiceUnavailableException('Logo scanning is unavailable.');
    return this.recordScan(actor, asset, scan.scannedSha256, scan.status);
  }

  private recordScan(actor: Actor, asset: { id: string; mediaId: string; media: Media }, checksum: string,
    status: 'CLEAN' | 'INFECTED') {
    return this.store.write(actor, p.brandingManage, async tx => {
      const profile = await tx.organizationProfile.findUniqueOrThrow({ where: { id: 1 } });
      const media = await tx.media.update({ where: { id: asset.mediaId, checksumSha256: checksum,
        ...(status === 'CLEAN' ? { scanStatus: asset.media.scanStatus } : {}) }, data: { scanStatus: status } });
      if (profile.logoId === asset.id && media.scanStatus === 'INFECTED')
        await tx.organizationProfile.update({ where: { id: 1 }, data: { logoId: null, version: { increment: 1 } } });
      await this.store.audit(tx, actor, 'ORGANIZATION_LOGO', asset.id, 'UPDATE', { scanStatus: media.scanStatus });
      return view(asset.id, media);
    });
  }

  async content(actor: Actor, shell = false) {
    const find = async (tx: SettingsStoreService['db'] | import('./settings-store.service').Tx) => {
      const row = await tx.organizationProfile.findUnique({ where: { id: 1 }, include: { logo: { include: { media: true } } } });
      return row?.logo?.profileId === 1 ? row.logo.media : null;
    };
    this.store.internal(actor);
    const media = shell ? await find(this.store.db) : await this.store.read(actor, p.profileView, find);
    if (!media) throw new NotFoundException('No organization logo is available.');
    await this.checkBytes(media);
    return new StreamableFile(this.storage.createReadStream(media.storageKey), { type: media.mimeType });
  }
}
