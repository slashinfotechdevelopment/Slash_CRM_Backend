import { trainingDocumentsRoutes } from '../routes/training-documents.routes';
import { Controller, Get, Header, Param, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { maxCommercialUpload, type Upload } from '../../commercial-documents/services/commercial-media.service';
import type { Actor } from '../../settings/services/settings-store.service';
import { TrainingDocumentsService } from '../services/training-documents.service';

@Controller(trainingDocumentsRoutes.prefix)
@UseGuards(JwtAuthGuard)
export class TrainingDocumentsController {
  constructor(
    private readonly trainingDocumentsService: TrainingDocumentsService,
  ) {}

  @Get()
  list(@CurrentUser() actor: Actor, @Param('batchId') batchId: string) {
    return this.trainingDocumentsService.list(actor, batchId);
  }

  @Post()
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))
  async upload(@CurrentUser() actor: Actor, @Param('batchId') raw: string, @Query('submissionId') input: string | undefined,
    @UploadedFile() file: Upload | undefined) {
    return this.trainingDocumentsService.upload(actor, raw, input, file);
  }

  @Get(trainingDocumentsRoutes.downloadPath)
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(@CurrentUser() actor: Actor, @Param('batchId') batchId: string, @Param('documentId') id: string) {
    return this.trainingDocumentsService.download(actor, batchId, id);
  }
}
