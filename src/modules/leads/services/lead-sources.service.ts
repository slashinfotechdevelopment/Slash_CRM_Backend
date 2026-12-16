import { Injectable, BadRequestException, HttpException, HttpStatus, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { LeadCodeService } from './lead-code.service';
import { normalizePhoneNumber } from '../utils/lead-phone.util';
import type { ImportLeadsDto, PublicInquiryDto } from '../dto/lead.dto';
import { LeadCatalogService } from './lead-catalog.service';
import { enquiryScope, leadConflictMessage, leadTransaction } from '../repositories/lead-enquiry.repository';
import { LeadImportsService } from './lead-imports.service';
import { LeadWritesService } from './lead-writes.service';
import {
  LeadSource,
  LeadPriority,
  LeadStatus,
  LeadQualificationStatus,
  LeadActivityType,
} from '../../../generated/prisma/client';

@Injectable()
export class LeadSourcesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leadCodeService: LeadCodeService,
    private readonly catalog: LeadCatalogService,
    private readonly imports: LeadImportsService,
    private readonly writes: LeadWritesService,
  ) {}

  private readonly inquiryRateLimits = new Map<string, { count: number; resetTime: number }>();

  private checkInquiryRateLimit(key: string, maxLimit = 5, windowMs = 10 * 60 * 1000) {
    const now = Date.now();
    const entry = this.inquiryRateLimits.get(key);
    if (!entry || now > entry.resetTime) {
      this.inquiryRateLimits.set(key, { count: 1, resetTime: now + windowMs });
      return;
    }
    if (entry.count >= maxLimit) {
      throw new HttpException(
        'Too many inquiries submitted from this source. Please wait a few minutes before trying again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    entry.count += 1;

    // Periodic cleanup of expired entries
    if (this.inquiryRateLimits.size > 1000) {
      for (const [k, v] of this.inquiryRateLimits.entries()) {
        if (now > v.resetTime) {
          this.inquiryRateLimits.delete(k);
        }
      }
    }
  }

  /**
   * Public website lead ingestion (Phase 7.3)
   * - Enters the UNASSIGNED queue.
   * - Sets source = WEBSITE.
   * - Concurrency-safe duplicate phone check with anti-enumeration response.
   */
  async handlePublicInquiry(dto: PublicInquiryDto, ip?: string, userAgent?: string) {
    if (!dto.name || !dto.name.trim()) {
      throw new BadRequestException('Name is required.');
    }
    if (!dto.phone || !dto.phone.trim()) {
      throw new BadRequestException('Phone number is required.');
    }

    const normalizedPhone = normalizePhoneNumber(dto.phone);

    // Rate-limit checks by IP (exempt loopback in test/dev) and normalized phone
    const isLoopback = !ip || ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
    if (!isLoopback) {
      this.checkInquiryRateLimit(`ip:${ip}`, 30, 10 * 60 * 1000);
    }
    this.checkInquiryRateLimit(`phone:${normalizedPhone}`, 5, 10 * 60 * 1000);

    try {
      await leadTransaction(this.prisma, async (tx) => {
        const classification = await this.catalog.resolve(tx, dto, 'public');
        const existing = await tx.lead.findFirst({
          where: { normalizedPhone, enquiryScope: enquiryScope(classification), deletedAt: null },
          select: { id: true },
        });
        if (existing) {
          await tx.leadActivity.create({ data: {
            leadId: existing.id, type: LeadActivityType.NOTE, title: 'Repeat Website Inquiry Received',
            description: `Repeat website inquiry from ${dto.name}. Message: ${dto.message || 'None'}. Course: ${dto.course || 'None'}.`,
            metadata: { ip, userAgent, name: dto.name, phone: dto.phone, course: dto.course },
          } });
          return;
        }
        const technicalCreator = await tx.user.findFirst({
          where: { userType: { code: 'SUPER_ADMIN' }, status: 'ACTIVE', deletedAt: null }, select: { id: true },
        });
        if (!technicalCreator) throw new ServiceUnavailableException('Enquiry intake is unavailable.');
        const createdById = technicalCreator.id;
        const leadCode = await this.leadCodeService.generateNextCode(tx);
        const newLead = await tx.lead.create({
          data: {
            ...classification,
            leadCode,
            leadDate: new Date(),
            leadName: dto.name.trim(),
            phone: dto.phone.trim(),
            normalizedPhone,
            email: dto.email ? dto.email.trim().toLowerCase() : null,
            interestedCourse: dto.course ? dto.course.trim() : null,
            location: dto.location ? dto.location.trim() : null,
            requirementDescription: dto.message ? dto.message.trim() : null,
            source: LeadSource.WEBSITE,
            sourceDetails: dto.sourceDetails || 'Website Contact Form',
            campaignName: dto.campaignName || null,
            createdById,
            departmentId: null, // Unassigned queue
            assignedToId: null, // Unassigned
            priority: LeadPriority.HIGH, // Inbound website inquiries receive high priority
            status: LeadStatus.NEW,
            qualificationStatus: LeadQualificationStatus.PENDING,
          },
        });

        await tx.leadActivity.create({
          data: {
            leadId: newLead.id,
            type: LeadActivityType.NOTE,
            title: 'Website Inbound Inquiry',
            description: `Inbound website inquiry submitted for ${dto.course || 'general inquiry'}.`,
            metadata: { ip, userAgent },
          },
        });

        await this.writes.audit(tx, { actor: { sub: createdById, userType: 'SUPER_ADMIN' }, ipAddress: ip, userAgent },
          'CREATE', newLead.id, undefined, classification);
      });
    } catch (error) {
      if (!(error instanceof ConflictException) || error.message !== leadConflictMessage) throw error;
    }
    return {
      success: true,
      message: 'Thank you for reaching out! Your inquiry has been received and our team will get in touch shortly.',
      data: { inquiryReceived: true },
    };
  }

  importLeads(dto: ImportLeadsDto, actorId: string, actorType: string) {
    return this.imports.importLeads(dto, { sub: actorId, userType: actorType });
  }
}
