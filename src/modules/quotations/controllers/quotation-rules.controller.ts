import { quotationRulesRoutes } from '../routes/quotation-rules.routes';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { Actor } from '../services/quotation-access.service';
import { id } from '../utils/quotation-input.util';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';
import { QuotationRulesService } from '../services/quotation-rules.service';

@ApiTags('Quotation approval rules')
@ApiBearerAuth()
@Controller(quotationRulesRoutes.prefix)
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions(p.rules)
export class QuotationRulesController {
  constructor(private readonly rules: QuotationRulesService) {}

  @Get() list(@CurrentUser() actor: Actor) { return this.rules.list(actor); }

  @Get(quotationRulesRoutes.lookupsPath) lookups(@CurrentUser() actor: Actor) { return this.rules.lookups(actor); }

  @Post() create(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.rules.save(actor, input); }

  @Patch(quotationRulesRoutes.updatePath) update(@CurrentUser() actor: Actor, @Param('id') identifier: string, @Body() input: unknown) {
    return this.rules.save(actor, input, id(identifier));
  }

  @Post(quotationRulesRoutes.previewPath) @HttpCode(200) preview(@CurrentUser() actor: Actor, @Body() input: unknown) {
    return this.rules.preview(actor, input);
  }
}
