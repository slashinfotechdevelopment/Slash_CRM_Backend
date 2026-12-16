import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import type { CreateLeadDto, UpdateLeadDto } from '../dto/lead.dto';
import { LeadWritesService } from './lead-writes.service';

@Injectable()
export class LeadsService {
  constructor(private readonly prisma: PrismaService,
    private readonly writes: LeadWritesService) {}

  private async actorType(id: string, type?: string) {
    const actual = type ?? (await this.prisma.user.findFirst({
      where: { id, status: 'ACTIVE', deletedAt: null }, select: { userType: { select: { code: true } } },
    }))?.userType?.code;
    if (!actual) throw new ForbiddenException('Lead actor is unavailable.');
    return actual;
  }

  async create(dto: CreateLeadDto, actorUserId: string, ipAddress?: string, userAgent?: string, actorUserType?: string) {
    return this.writes.create(dto, { actor: { sub: actorUserId, userType: await this.actorType(actorUserId, actorUserType) }, ipAddress, userAgent });
  }

  update(id: string, dto: UpdateLeadDto, actorUserId: string, actorUserType: string, ipAddress?: string, userAgent?: string) {
    return this.writes.update(id, dto, { actor: { sub: actorUserId, userType: actorUserType }, ipAddress, userAgent });
  }

  remove(id: string, actorUserId: string, actorUserType: string, ipAddress?: string, userAgent?: string) {
    return this.writes.remove(id, { actor: { sub: actorUserId, userType: actorUserType }, ipAddress, userAgent });
  }

  async restore(id: string, actorUserId: string, ipAddress?: string, userAgent?: string, actorUserType?: string) {
    return this.writes.restore(id, { actor: { sub: actorUserId, userType: await this.actorType(actorUserId, actorUserType) }, ipAddress, userAgent });
  }
}
