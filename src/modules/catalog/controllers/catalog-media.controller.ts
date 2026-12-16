import { catalogMediaRoutes } from '../routes/catalog-media.routes';
import {
  BadRequestException, CanActivate, Controller, Delete, ExecutionContext, Get, Header,
  HttpCode, Injectable, Param, ParseBoolPipe, Post, Query, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CatalogMediaPurpose } from '../../../generated/prisma/enums';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { getTaskAttachmentMulterOptions } from '../../tasks/storage/config/multer-task-attachment.config';
import { catalogPermissions as p, type CatalogActor } from '../services/catalog-access.service';
import type { CatalogUpload } from '../services/catalog-media-files.service';
import { CatalogMediaService } from '../services/catalog-media.service';
import { MediaQueryDto } from '../dto/catalog-media.dto';

const roots = ['media', 'plans/:planId/media'];
const routes = (suffix: string) => roots.map(root => root + suffix);
const storage: NonNullable<Parameters<typeof FileInterceptor>[1]> = getTaskAttachmentMulterOptions();
const uploadOptions = { ...storage, limits: { ...storage.limits, fields: 0, parts: 2 } };

@Injectable()
export class CatalogMediaUploadGuard implements CanActivate {
  constructor(private readonly media: CatalogMediaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request & { user: CatalogActor }>();
    const purpose = request.query.purpose;
    const validPurpose = Object.values(CatalogMediaPurpose).find(value => value === purpose);
    if (!validPurpose)
      throw new BadRequestException('Choose a valid attachment type.');
    const { offeringId, planId } = request.params as Record<string, string | undefined>;
    if (!offeringId) throw new BadRequestException('Catalog offering is required.');
    await this.media.authorizeUpload({ offeringId, planId }, validPurpose, request.user);
    return true;
  }
}

@ApiTags('Catalog media')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller(catalogMediaRoutes.prefix)
export class CatalogMediaController {
  constructor(private readonly media: CatalogMediaService) {}

  @Get(roots)
  @RequirePermissions(p.view)
  list(@Param('offeringId') offeringId: string, @Param('planId') planId: string | undefined,
       @Query() query: MediaQueryDto, @CurrentUser() actor: CatalogActor) {
    return this.media.list({ offeringId, planId }, actor, query, query.historical);
  }

  @Get(routes('/:id'))
  @RequirePermissions(p.view)
  detail(@Param('offeringId') offeringId: string, @Param('planId') planId: string | undefined,
         @Param('id') id: string, @Query('historical', new ParseBoolPipe({ optional: true })) historical: boolean,
         @CurrentUser() actor: CatalogActor) {
    return this.media.detail({ offeringId, planId }, id, actor, Boolean(historical));
  }

  @Get(routes('/:id/content'))
  @RequirePermissions(p.view)
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  content(@Param('offeringId') offeringId: string, @Param('planId') planId: string | undefined,
          @Param('id') id: string, @Query('historical', new ParseBoolPipe({ optional: true })) historical: boolean,
          @Query('preview', new ParseBoolPipe({ optional: true })) preview: boolean,
          @CurrentUser() actor: CatalogActor) {
    return this.media.content({ offeringId, planId }, id, actor, Boolean(historical), Boolean(preview));
  }

  @Post([...roots, ...routes('/:replacesId/replacement')])
  @RequirePermissions(p.view, p.media)
  @UseGuards(CatalogMediaUploadGuard)
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', uploadOptions))
  upload(@Param('offeringId') offeringId: string, @Param('planId') planId: string | undefined,
         @Param('replacesId') replacesId: string | undefined, @Query('purpose') purpose: CatalogMediaPurpose,
         @UploadedFile() file: CatalogUpload | undefined, @CurrentUser() actor: CatalogActor) {
    return this.media.upload({ offeringId, planId }, purpose, file, actor, replacesId);
  }

  @Post(routes('/:id/rescan'))
  @RequirePermissions(p.view, p.media)
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @HttpCode(200)
  rescan(@Param('offeringId') offeringId: string, @Param('planId') planId: string | undefined,
         @Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.media.refreshScan({ offeringId, planId }, id, actor);
  }

  @Delete(routes('/:id'))
  @RequirePermissions(p.view, p.media, p.archive)
  archive(@Param('offeringId') offeringId: string, @Param('planId') planId: string | undefined,
          @Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.media.transition({ offeringId, planId }, id, actor, false);
  }

  @Post(routes('/:id/restore'))
  @RequirePermissions(p.view, p.media, p.restore)
  @HttpCode(200)
  restore(@Param('offeringId') offeringId: string, @Param('planId') planId: string | undefined,
          @Param('id') id: string, @CurrentUser() actor: CatalogActor) {
    return this.media.transition({ offeringId, planId }, id, actor, true);
  }
}
