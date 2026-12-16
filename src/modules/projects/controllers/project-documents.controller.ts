import { projectDocumentsRoutes } from '../routes/project-documents.routes';
import { Controller, Get, Header, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { maxCommercialUpload, type Upload } from '../../commercial-documents/services/commercial-media.service';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { ProjectDocumentsService } from '../services/project-documents.service';

@Controller(projectDocumentsRoutes.prefix)
@UseGuards(JwtAuthGuard)
export class ProjectDocumentsController {
  constructor(
    private readonly projectDocumentsService: ProjectDocumentsService,
  ) {}

  @Get()
  list(@CurrentUser() actor: Actor, @Param('id') id: string) {
    return this.projectDocumentsService.list(actor, id);
  }

  @Post()
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))
  upload(@CurrentUser() actor: Actor, @Param('id') id: string, @UploadedFile() file: Upload | undefined) {
    return this.projectDocumentsService.store(actor, idText(id), null, file);
  }

  @Post(projectDocumentsRoutes.uploadDeliverablePath)
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))
  uploadDeliverable(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('deliverable') deliverable: string,
    @UploadedFile() file: Upload | undefined) {
    return this.projectDocumentsService.store(actor, idText(id), idText(deliverable), file);
  }

  @Post(projectDocumentsRoutes.uploadExpensePath)
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))
  uploadExpense(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('expense') expense: string,
    @UploadedFile() file: Upload | undefined) {
    return this.projectDocumentsService.store(actor, idText(id), null, file, idText(expense));
  }

  @Get(projectDocumentsRoutes.downloadPath)
  @Header('Cache-Control', 'no-store, private')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('document') doc: string) {
    return this.projectDocumentsService.download(actor, id, doc);
  }
}
