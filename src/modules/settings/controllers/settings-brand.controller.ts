import { settingsBrandRoutes } from '../routes/settings-brand.routes';
import { Body, Controller, Get, Header, HttpCode, Injectable, Param, Post, Query, UploadedFile,
  UseGuards, UseInterceptors, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { getTaskAttachmentMulterOptions } from '../../tasks/storage/config/multer-task-attachment.config';
import { SettingsBrandingService, type LogoUpload } from '../services/settings-branding.service';
import type { Actor } from '../services/settings-store.service';

@Injectable()
export class LogoUploadGuard implements CanActivate {
  constructor(private readonly branding: SettingsBrandingService) {}

  async canActivate(context: ExecutionContext) {
    await this.branding.authorizeUpload(context.switchToHttp().getRequest<{ user: Actor }>().user);
    return true;
  }
}

const spool = getTaskAttachmentMulterOptions();

@UseGuards(JwtAuthGuard)
@Controller(settingsBrandRoutes.prefix)
export class SettingsBrandController {
  constructor(private readonly branding: SettingsBrandingService) {}

  @Get(settingsBrandRoutes.listPath)
  list(@CurrentUser() actor: Actor, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.branding.list(actor, page, limit);
  }

  @Get(settingsBrandRoutes.logoPath)
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  logo(@CurrentUser() actor: Actor) {
    return this.branding.content(actor);
  }

  @Get(settingsBrandRoutes.shellLogoPath)
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  shellLogo(@CurrentUser() actor: Actor) {
    return this.branding.content(actor, true);
  }

  @Post(settingsBrandRoutes.uploadPath)
  @UseGuards(LogoUploadGuard)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { ...spool, limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 2 } }))
  upload(@CurrentUser() actor: Actor, @UploadedFile() file?: LogoUpload) { return this.branding.upload(actor, file); }

  @Post(settingsBrandRoutes.promotePath)
  @HttpCode(200)
  promote(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.branding.promote(actor, id, body);
  }

  @Post(settingsBrandRoutes.rescanPath)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @HttpCode(200)
  rescan(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.branding.rescan(actor, id); }
}
