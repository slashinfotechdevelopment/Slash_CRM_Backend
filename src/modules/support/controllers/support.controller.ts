import { supportRoutes } from '../routes/support.routes';
import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Query,
  UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Public } from '../../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { maxCommercialUpload, type Upload } from '../../commercial-documents/services/commercial-media.service';
import { CommercialPrivacy } from '../../commercial-documents/interceptors/commercial-privacy.interceptor';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { SupportAttachmentsService } from '../services/support-attachments.service';
import { SupportConversationService } from '../services/support-conversation.service';
import { CreateSupportTicketDto, SupportAssignDto, SupportReplyDto, SupportSubmissionDto, SupportTransitionDto } from '../dto/support-input.dto';
import { SupportLinksService } from '../services/support-links.service';
import { SupportReadsService } from '../services/support-reads.service';
import { SupportReferencesService } from '../services/support-references.service';
import { SupportSettingsService } from '../services/support-settings.service';
import { SupportTicketsService } from '../services/support-tickets.service';
import { SupportWorkService } from '../services/support-work.service';

const fileOptions = { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0 } };

@Controller(supportRoutes.prefix)
@UseGuards(JwtAuthGuard)
@UseInterceptors(CommercialPrivacy)
export class SupportController {
  constructor(private readonly tickets: SupportTicketsService, private readonly reads: SupportReadsService, private readonly settings: SupportSettingsService,
    private readonly conversation: SupportConversationService, private readonly links: SupportLinksService, private readonly files: SupportAttachmentsService,
    private readonly references: SupportReferencesService, private readonly work: SupportWorkService) {}

  @Get(supportRoutes.listPath)
  list(@CurrentUser() actor: Actor, @Query() q: unknown) { return this.reads.list(actor, q); }

  @Post(supportRoutes.createPath)
  create(@CurrentUser() actor: Actor, @Body() body: CreateSupportTicketDto) { return this.tickets.create(actor, body); }

  @Get(supportRoutes.configurationPath)
  configuration(@CurrentUser() actor: Actor, @Query('mode') mode?: string) { return this.settings.catalogue(actor, mode); }

  @Patch(supportRoutes.policyPath)
  policy(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.settings.changePolicy(actor, body); }

  @Patch(supportRoutes.masterPath)
  master(@CurrentUser() actor: Actor, @Param('kind') kind: string, @Param('key') key: string, @Body() body: unknown) {
    return this.settings.save(actor, kind, key, body);
  }

  @Get(supportRoutes.destinationsPath)
  destinations(@CurrentUser() actor: Actor, @Query('departmentId') department?: string) {
    return this.reads.destinations(actor, department);
  }

  @Get(supportRoutes.clientsPath)
  clients(@CurrentUser() actor: Actor, @Query('clientId') id?: string, @Query('search') search?: string) {
    return this.reads.clientsForSupport(actor, id, search);
  }

  @Get(supportRoutes.dashboardPath)
  dashboard(@CurrentUser() actor: Actor, @Query() q: unknown) { return this.reads.dashboard(actor, q); }

  @Get(supportRoutes.reportsPath)
  reports(@CurrentUser() actor: Actor, @Query() q: unknown) { return this.reads.list(actor, q, true); }

  @Get(supportRoutes.exportPath)
  export(@CurrentUser() actor: Actor, @Query() q: unknown) { return this.reads.export(actor, q); }

  @Post(supportRoutes.issueSubmissionPath)
  issueSubmission(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.links.issue(actor, null, body); }

  @Patch(supportRoutes.revokePath)
  revoke(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.links.revoke(actor, idText(id)); }

  @Get(supportRoutes.detailPath)
  detail(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.reads.detail(actor, idText(id)); }

  @Patch(supportRoutes.assignPath)
  assign(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: SupportAssignDto) {
    return this.tickets.assign(actor, idText(id), body);
  }

  @Patch(supportRoutes.transitionPath)
  transition(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: SupportTransitionDto) {
    return this.tickets.changeStatus(actor, idText(id), body);
  }

  @Get(supportRoutes.historyPath)
  history(@CurrentUser() actor: Actor, @Param('id') id: string, @Query('page') page?: string) {
    return this.reads.events(actor, idText(id), page);
  }

  @Get(supportRoutes.messagesPath)
  messages(@CurrentUser() actor: Actor, @Param('id') id: string, @Query('page') page?: string) {
    return this.conversation.history(actor, idText(id), page);
  }

  @Post(supportRoutes.replyPath)
  reply(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: SupportReplyDto) {
    return this.conversation.write(actor, idText(id), body.body, false);
  }

  @Post(supportRoutes.notePath)
  note(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: SupportReplyDto) {
    return this.conversation.write(actor, idText(id), body.body, true);
  }

  @Post(supportRoutes.uploadPath)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', fileOptions))
  upload(@CurrentUser() actor: Actor, @Param('id') ticketId: string, @Param('messageId') messageId: string, @UploadedFile() file?: Upload) {
    return this.files.upload({ actor, ticketId: idText(ticketId) }, idText(messageId), file);
  }

  @Get(supportRoutes.downloadPath)
  download(@CurrentUser() actor: Actor, @Param('id') ticketId: string, @Param('attachmentId') id: string) {
    return this.files.download({ actor, ticketId: idText(ticketId) }, idText(id));
  }

  @Get(supportRoutes.trackingLinksPath)
  trackingLinks(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.links.list(actor, idText(id)); }

  @Post(supportRoutes.issueTrackingPath)
  issueTracking(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.links.issue(actor, idText(id), body);
  }

  @Get(supportRoutes.listReferencesPath)
  listReferences(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.references.list(actor, idText(id)); }

  @Post(supportRoutes.addReferencePath)
  addReference(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.references.add(actor, idText(id), body);
  }

  @Get(supportRoutes.linkedWorkPath)
  linkedWork(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.work.list(actor, idText(id)); }

  @Post(supportRoutes.linkTaskPath)
  linkTask(@CurrentUser() actor: Actor, @Param('id') id: string, @Body('taskId') taskId: string) {
    return this.work.link(actor, idText(id), idText(taskId));
  }

  @Post(supportRoutes.createTaskPath)
  createTask(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.work.create(actor, idText(id), body);
  }
}

@Controller(supportRoutes.prefix2)
@Public()
@Throttle({ default: { limit: 35, ttl: 60000 } })
@UseInterceptors(CommercialPrivacy)
export class PublicSupportController {
  constructor(private readonly links: SupportLinksService, private readonly files: SupportAttachmentsService) {}

  @Get(supportRoutes.submissionPath)
  submission(@Headers('authorization') header?: string) { return this.links.submissionOptions(header); }

  @Post(supportRoutes.submitPath)
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  submit(@Headers('authorization') header: string | undefined, @Body() body: SupportSubmissionDto) {
    return this.links.submit(header, body);
  }

  @Get(supportRoutes.trackPath)
  track(@Headers('authorization') header: string | undefined, @Query('page') page?: string) {
    return this.links.track(header, page);
  }

  @Post(supportRoutes.replyPath2)
  reply(@Headers('authorization') header: string | undefined, @Body() body: SupportReplyDto) {
    return this.links.reply(header, body.body);
  }

  @Post(supportRoutes.statusPath) @HttpCode(200)
  status(@Headers('authorization') header: string | undefined, @Body() body: SupportTransitionDto) {
    return this.links.transition(header, body);
  }

  @Post(supportRoutes.uploadPath2)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', fileOptions))
  upload(@Headers('authorization') authorization: string | undefined, @Param('id') id: string, @UploadedFile() file?: Upload) {
    return this.files.upload({ authorization }, idText(id), file);
  }

  @Get(supportRoutes.downloadPath2)
  download(@Headers('authorization') authorization: string | undefined, @Param('id') id: string) {
    return this.files.download({ authorization }, idText(id));
  }
}
