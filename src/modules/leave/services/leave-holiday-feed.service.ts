import { Injectable } from '@nestjs/common';
import { AuditAction, RecordStatus, WorkCalendarScope } from '../../../generated/prisma/enums';
import { SyncGoogleHolidaysDto } from '../dto/sync-google-holidays.dto';
import { computeScopeKey, formatDateOnly, parseDateOnly } from '../utils/leave.util';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';

@Injectable()
export class LeaveHolidayFeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Generates an RFC 5545 iCalendar (.ics) feed of holidays for Google Calendar subscription or import.
   */
  async getHolidaysIcsFeed(year?: number): Promise<string> {
    const holidays = await this.prisma.holiday.findMany({
      where: {
        status: RecordStatus.ACTIVE,
        ...(year ? { year } : {}),
      },
      orderBy: { date: 'asc' },
    });

    const nowStr = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const icsLines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Slash Infotech CRM//Leave Management//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Slash Infotech Public Holidays',
      'X-WR-TIMEZONE:Asia/Kolkata',
    ];

    for (const h of holidays) {
      const dateStr = formatDateOnly(h.date).replace(/-/g, '');
      const nextDay = new Date(h.date);
      nextDay.setDate(nextDay.getDate() + 1);
      const nextDateStr = formatDateOnly(nextDay).replace(/-/g, '');

      icsLines.push(
        'BEGIN:VEVENT',
        `UID:holiday-${h.id}@slashinfotech.com`,
        `DTSTAMP:${nowStr}`,
        `DTSTART;VALUE=DATE:${dateStr}`,
        `DTEND;VALUE=DATE:${nextDateStr}`,
        `SUMMARY:${h.name}`,
        `DESCRIPTION:${h.description || 'Public Company Holiday'}`,
        'STATUS:CONFIRMED',
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      );
    }

    icsLines.push('END:VCALENDAR');
    return icsLines.join('\r\n');
  }

  /**
   * Automatically populates standard government gazetted holidays for the specified year.
   */
  async syncGoogleCalendarHolidays(dto: SyncGoogleHolidaysDto, actorUserId: string) {
    const targetYear = dto.year;
    const presets = this.getGazettedHolidaysPreset(targetYear);

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    for (const item of presets) {
      const holidayDate = parseDateOnly(item.date);
      const { scopeKey, scopeValue } = computeScopeKey(WorkCalendarScope.GLOBAL);

      const existing = await this.prisma.holiday.findUnique({
        where: {
          unique_holiday_date_scope: {
            date: holidayDate,
            scopeKey,
          },
        },
      });

      if (!existing) {
        await this.prisma.holiday.create({
          data: {
            name: item.name,
            date: holidayDate,
            year: targetYear,
            description: item.description,
            isOptional: item.isOptional ?? false,
            status: RecordStatus.ACTIVE,
            scopeType: WorkCalendarScope.GLOBAL,
            scopeValue,
            scopeKey,
          },
        });
        createdCount++;
      } else if (dto.overwriteExisting) {
        await this.prisma.holiday.update({
          where: { id: existing.id },
          data: {
            name: item.name,
            description: item.description,
            isOptional: item.isOptional ?? false,
            status: RecordStatus.ACTIVE,
          },
        });
        updatedCount++;
      } else {
        skippedCount++;
      }
    }

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.CREATE,
      module: 'leave',
      entityType: 'HolidaySync',
      entityId: `sync-${targetYear}`,
      newValues: { targetYear, createdCount, updatedCount, skippedCount },
    });

    return {
      year: targetYear,
      totalPresets: presets.length,
      createdCount,
      updatedCount,
      skippedCount,
      message: `Successfully synchronized ${createdCount} new government holidays for ${targetYear} (${skippedCount} already existed).`,
    };
  }

  getGazettedHolidaysPreset(year: number) {
    return [
      { name: "New Year's Day", date: `${year}-01-01`, description: 'New Year celebration', isOptional: false },
      { name: 'Pongal / Makar Sankranti', date: `${year}-01-14`, description: 'Harvest Festival', isOptional: false },
      { name: 'Thiruvalluvar Day', date: `${year}-01-15`, description: 'Tamil Heritage Day', isOptional: false },
      { name: 'Uzhavar Thirunal', date: `${year}-01-16`, description: "Farmers' Festival", isOptional: false },
      { name: 'Republic Day', date: `${year}-01-26`, description: 'Indian Republic Day', isOptional: false },
      { name: 'Maha Shivaratri', date: `${year}-02-15`, description: 'Religious Festival', isOptional: true },
      { name: 'Holi', date: `${year}-03-04`, description: 'Festival of Colors', isOptional: false },
      { name: 'Telugu New Year (Ugadi)', date: `${year}-03-19`, description: 'Regional New Year', isOptional: true },
      { name: 'Eid ul-Fitr (Ramzan)', date: `${year}-03-20`, description: 'Islamic Festival', isOptional: false },
      { name: 'Good Friday', date: `${year}-04-03`, description: 'Christian Holiday', isOptional: false },
      { name: 'Tamil New Year / Dr. B.R. Ambedkar Jayanti', date: `${year}-04-14`, description: 'National and State Holiday', isOptional: false },
      { name: 'May Day (International Workers Day)', date: `${year}-05-01`, description: 'Labor Day', isOptional: false },
      { name: 'Bakrid / Eid al-Adha', date: `${year}-05-27`, description: 'Feast of the Sacrifice', isOptional: false },
      { name: 'Muharram', date: `${year}-06-25`, description: 'Islamic New Year Observance', isOptional: false },
      { name: 'Independence Day', date: `${year}-08-15`, description: 'Indian Independence Day', isOptional: false },
      { name: 'Milad-un-Nabi', date: `${year}-08-25`, description: "Prophet's Birthday", isOptional: true },
      { name: 'Vinayakar Chathurthi / Ganesh Chaturthi', date: `${year}-09-14`, description: 'Ganesh Chaturthi', isOptional: false },
      { name: 'Mahatma Gandhi Jayanti', date: `${year}-10-02`, description: 'Birth of Mahatma Gandhi', isOptional: false },
      { name: 'Ayutha Pooja', date: `${year}-10-19`, description: 'Worship of Tools and Crafts', isOptional: false },
      { name: 'Vijaya Dasami (Dussehra)', date: `${year}-10-20`, description: 'Victory of Good over Evil', isOptional: false },
      { name: 'Deepavali / Diwali', date: `${year}-11-08`, description: 'Festival of Lights', isOptional: false },
      { name: 'Christmas Day', date: `${year}-12-25`, description: 'Christmas Celebration', isOptional: false },
    ];
  }
}
