import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';
import type { CatalogActor } from '../../catalog/services/catalog-access.service';
import type { ImportLeadsDto, ImportLeadRowDto } from '../dto/lead.dto';
import type { LeadClassificationDto } from '../dto/lead-classification.dto';
import { LeadCatalogService } from './lead-catalog.service';
import { LeadCodeService } from './lead-code.service';
import { parseImportDate } from '../utils/lead-date.util';
import { enquiryScope, leadConflictMessage, leadTransaction } from '../repositories/lead-enquiry.repository';
import { normalizePhoneNumber } from '../utils/lead-phone.util';
import { LeadReadsService } from './lead-reads.service';
import { LeadWritesService } from './lead-writes.service';

@Injectable()
export class LeadImportsService {
  constructor(private readonly prisma: PrismaService, private readonly catalog: LeadCatalogService,
    private readonly codes: LeadCodeService, private readonly reads: LeadReadsService, private readonly writes: LeadWritesService) {}

  async importLeads({ rows, dryRun }: ImportLeadsDto, actor: CatalogActor) {
    if (!rows?.length || rows.length > 500) throw new BadRequestException('Provide between one and 500 import rows.');
    await this.reads.resolveActorDataScope(actor.sub, actor.userType, 'leads.import');
    const errors: { rowIndex: number; rowName: string; phone: string; reason: string }[] = [];
    const preview: { rowIndex: number; leadName: string; normalizedPhone: string; course?: string; location?: string; feedback1?: string }[] = [];
    const importedLeads: { id: string; leadCode: string; name: string; phone: string }[] = [];
    const seen = new Set<string>();
    const legacyIndex = dryRun && (await this.prisma.$queryRaw<{ name: string }[]>`
      SELECT INDEX_NAME name FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='leads' AND INDEX_NAME='uq_active_lead_normalized_phone'
    `).length > 0;
    let validCount = 0;
    for (const [index, row] of rows.entries()) {
      const rowIndex = index + 1;
      try {
        if (!row.name?.trim()) throw new BadRequestException('Missing lead name.');
        const normalizedPhone = normalizePhoneNumber(row.contact);
        const result = await leadTransaction(this.prisma, async (tx) => {
          const classification = await this.catalog.resolve(tx, row, actor);
          if (dryRun) {
            const enquiry = enquiryScope(classification)!;
            const key = normalizedPhone + '/' + (legacyIndex ? '' : enquiry);
            if (seen.has(key)) throw new BadRequestException('Duplicate enquiry within the import.');
            const conflict = await tx.lead.findFirst({
              where: { normalizedPhone, deletedAt: null, enquiryScope: legacyIndex ? undefined : enquiry },
              select: { id: true },
            });
            if (conflict) throw new BadRequestException(leadConflictMessage);
            return { key, classification } as const;
          }
          const created = await this.createRow(tx, row, actor, normalizedPhone, classification);
          return { created } as const;
        });
        if (result.created) {
          const { id, leadCode, leadName, normalizedPhone: phone } = result.created;
          importedLeads.push({ id, leadCode, name: leadName, phone });
        } else {
          seen.add(result.key);
          if (preview.length < 5) preview.push({
            rowIndex, leadName: row.name, normalizedPhone, course: row.course, location: row.location, feedback1: row.feedback1,
            ...result.classification,
          });
        }
        validCount++;
      } catch (error) {
        if (!(error instanceof HttpException) || ![400, 403, 409].includes(error.getStatus())) throw error;
        errors.push({ rowIndex, rowName: row.name, phone: row.contact,
          reason: error.getStatus() === 403 ? 'Catalog selection is outside your permissions.' : error.message });
      }
    }
    return dryRun ? { dryRun: true, totalRows: rows.length, validCount, errorCount: errors.length, errors, preview } :
      { success: true, totalRows: rows.length, importedCount: validCount, failedCount: errors.length, errors, importedLeads };
  }

  private async createRow(tx: Prisma.TransactionClient, row: ImportLeadRowDto, actor: CatalogActor,
    normalizedPhone: string, classification: LeadClassificationDto) {
    const leadDate = parseImportDate(row.date);
    const lead = await tx.lead.create({ data: {
      ...classification, leadCode: await this.codes.generateNextCode(tx),
      leadDate: Number.isNaN(leadDate.getTime()) ? new Date() : leadDate,
      leadName: row.name.trim(), phone: row.contact.trim(), normalizedPhone,
      email: row.email?.trim().toLowerCase() || null, companyName: row.companyName?.trim() || null,
      interestedCourse: row.course?.trim() || null, location: row.location?.trim() || null,
      feedback1: row.feedback1 || null, feedback2: row.feedback2 || null, feedback3: row.feedback3 || null,
      source: 'EXCEL_IMPORT', sourceDetails: row.sourceDetails || 'Spreadsheet Import',
      campaignName: row.campaignName || null, createdById: actor.sub,
    } });
    await tx.leadActivity.create({ data: {
      leadId: lead.id, actorId: actor.sub, type: 'NOTE', title: 'Lead Imported',
      description: `Imported via spreadsheet. Feedback 1: ${row.feedback1 || 'N/A'}.`,
    } });
    await this.writes.audit(tx, { actor }, 'CREATE', lead.id, undefined, classification);
    return lead;
  }
}
