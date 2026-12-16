import { acceptanceEvidenceRoutes } from '../routes/acceptance-evidence.routes';
import { Controller, Get, Header, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { maxCommercialUpload, type Upload } from '../../commercial-documents/services/commercial-media.service';
import type { Actor } from '../../settings/services/settings-store.service';
import { AcceptanceEvidenceService } from '../services/acceptance-evidence.service';

@Controller(acceptanceEvidenceRoutes.prefix)
@UseGuards(JwtAuthGuard)
export class AcceptanceEvidenceController {
  constructor(
    private readonly acceptanceEvidenceService: AcceptanceEvidenceService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))
  async upload(@CurrentUser() actor: Actor, @Param('id') id: string, @UploadedFile() file: Upload | undefined) {
    return this.acceptanceEvidenceService.upload(actor, id, file);
  }

  @Get(acceptanceEvidenceRoutes.downloadPath)
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('attachment') attachment: string) {
    return this.acceptanceEvidenceService.download(actor, id, attachment);
  }
}
