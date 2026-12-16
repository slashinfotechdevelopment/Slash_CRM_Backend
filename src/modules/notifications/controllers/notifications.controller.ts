import { notificationsRoutes } from '../routes/notifications.routes';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CommercialPrivacy } from '../../commercial-documents/interceptors/commercial-privacy.interceptor';
import type { Actor } from '../../settings/services/settings-store.service';
import { NotificationConfigService } from '../services/notification-config.service';
import { NotificationHistoryService } from '../services/notification-history.service';
import { NotificationInboxService } from '../services/notification-inbox.service';
import { NotificationRetentionService } from '../services/notification-retention.service';

@Controller(notificationsRoutes.prefix)
@UseGuards(JwtAuthGuard)
@UseInterceptors(CommercialPrivacy)
export class NotificationsController {
  constructor(private readonly inbox: NotificationInboxService, private readonly config: NotificationConfigService) {}

  @Get()
  list(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.inbox.list(actor, query); }

  @Get(notificationsRoutes.countPath)
  count(@CurrentUser() actor: Actor) { return this.inbox.count(actor); }

  @Patch(notificationsRoutes.readAllPath)
  readAll(@CurrentUser() actor: Actor) { return this.inbox.readAll(actor); }

  @Get(notificationsRoutes.preferencesPath)
  preferences(@CurrentUser() actor: Actor) { return this.config.preferences(actor); }

  @Patch(notificationsRoutes.preferencePath)
  preference(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.config.savePreference(actor, body); }

  @Get(notificationsRoutes.openPath)
  open(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.inbox.change(actor, id, 'open'); }

  @Patch(notificationsRoutes.statePath)
  state(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('action') action: string) {
    return this.inbox.change(actor, id, action);
  }
}

@Controller(notificationsRoutes.prefix2)
@UseGuards(JwtAuthGuard)
@UseInterceptors(CommercialPrivacy)
export class NotificationAdminController {
  constructor(private readonly config: NotificationConfigService, private readonly delivery: NotificationHistoryService,
    private readonly retention: NotificationRetentionService) {}

  @Get(notificationsRoutes.overviewPath)
  overview(@CurrentUser() actor: Actor) { return this.config.overview(actor); }

  @Get(notificationsRoutes.metadataPath)
  metadata(@CurrentUser() actor: Actor) { return this.config.metadata(actor); }

  @Get(notificationsRoutes.rulesPath)
  rules(@CurrentUser() actor: Actor) { return this.config.rules(actor); }

  @Patch(notificationsRoutes.rulePath)
  rule(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) { return this.config.saveRule(actor, id, body); }

  @Get(notificationsRoutes.templatesPath)
  templates(@CurrentUser() actor: Actor) { return this.config.templates(actor); }

  @Patch(notificationsRoutes.templatePath)
  template(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) { return this.config.saveTemplate(actor, id, body); }

  @Post(notificationsRoutes.previewPath)
  preview(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.config.preview(actor, body); }

  @Get(notificationsRoutes.remindersPath)
  reminders(@CurrentUser() actor: Actor) { return this.config.reminderRules(actor); }

  @Patch(notificationsRoutes.reminderPath)
  reminder(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) { return this.config.saveReminder(actor, id, body); }

  @Get(notificationsRoutes.channelsPath)
  channels(@CurrentUser() actor: Actor) { return this.config.policies(actor); }

  @Patch(notificationsRoutes.channelPath)
  channel(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.config.changePolicy(actor, body); }

  @Get(notificationsRoutes.retentionPolicyPath)
  retentionPolicy(@CurrentUser() actor: Actor) { return this.config.policies(actor, true); }

  @Patch(notificationsRoutes.retentionSettingsPath)
  retentionSettings(@CurrentUser() actor: Actor, @Body() body: unknown) { return this.config.changePolicy(actor, body, true); }

  @Get(notificationsRoutes.previewCleanupPath)
  previewCleanup(@CurrentUser() actor: Actor) { return this.retention.preview(actor); }

  @Get(notificationsRoutes.historyPath)
  history(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.delivery.list(actor, query); }

  @Post(notificationsRoutes.retryPath)
  retry(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) { return this.delivery.retry(actor, id, body); }
}
