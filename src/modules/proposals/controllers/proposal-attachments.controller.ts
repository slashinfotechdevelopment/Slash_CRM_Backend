import { proposalAttachmentsRoutes } from '../routes/proposal-attachments.routes';
import { Controller, Get, Header, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { maxCommercialUpload, type Upload } from '../../commercial-documents/services/commercial-media.service';
import type { Actor } from '../../settings/services/settings-store.service';
import { ProposalAttachmentsService } from '../services/proposal-attachments.service';

@Controller(proposalAttachmentsRoutes.prefix)
@UseGuards(JwtAuthGuard)
export class ProposalAttachmentsController {
  constructor(
    private readonly proposalAttachmentsService: ProposalAttachmentsService,
  ) {}

  @Post(proposalAttachmentsRoutes.uploadPath)
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))
  async upload(@CurrentUser() actor: Actor, @Param('id') id: string, @UploadedFile() file: Upload | undefined) {
    return this.proposalAttachmentsService.upload(actor, id, file);
  }

  @Get(proposalAttachmentsRoutes.downloadPath)
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('attachment') attachment: string) {
    return this.proposalAttachmentsService.download(actor, id, attachment);
  }
}
