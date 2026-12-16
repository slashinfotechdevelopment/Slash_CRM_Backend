import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { AttendanceSessionStatus, AttendanceStatus, AuditAction } from '../../../generated/prisma/enums';
import { CheckInDto } from '../dto/check-in.dto';
import { createAsiaKolkataDateTime, formatDateOnly, getAsiaKolkataDateString, getPreviousDayString, parseDateOnly } from '../utils/attendance-calendar.util';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceShiftQueryService } from './attendance-shift-query.service';

@Injectable()
export class AttendanceCheckInService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly shiftsService: AttendanceShiftQueryService,
  ) {}

  /**
   * Performs server-authoritative employee check-in:
   * - Enforces single active session per employee (database + service level)
   * - Resolves attendance date in Asia/Kolkata timezone with overnight shift support
   * - Resolves effective shift and captures immutable historical snapshots
   * - Enforces multi-session policy via shiftDefinition.allowMultipleSessions
   * - Preserves raw telemetry and authoritative timestamps
   */
  async checkIn(userId: string, dto: CheckInDto = {}, actorUserId?: string) {
    const now = new Date();

    // 1. Guard against pre-existing active session
    const existingActiveSession = await this.prisma.attendanceSession.findFirst({
      where: { userId, status: AttendanceSessionStatus.ACTIVE },
    });
    if (existingActiveSession) {
      throw new ConflictException(
        'An active attendance session already exists. You must check out before starting a new session.',
      );
    }

    // 2. Guard against pre-existing active break
    const existingActiveBreak = await this.prisma.attendanceBreak.findFirst({
      where: { userId, endedAt: null },
    });
    if (existingActiveBreak) {
      throw new ConflictException(
        'You have an ongoing break. Please end the active break before checking in.',
      );
    }

    // 3. Resolve attendance date in Asia/Kolkata timezone
    const localTodayStr = getAsiaKolkataDateString(now);
    let attendanceDateStr = localTodayStr;

    // Overnight shift boundary check:
    // If checking in during early morning hours, check if yesterday was an overnight shift without sessions yet
    const yesterdayStr = getPreviousDayString(localTodayStr);
    const yesterdayShift = await this.shiftsService.getEffectiveShiftForDate(
      userId,
      yesterdayStr,
    );

    if (yesterdayShift && yesterdayShift.shiftDefinition.isOvernight) {
      const yesterdayDate = parseDateOnly(yesterdayStr);
      const yesterdayRecord = await this.prisma.attendanceRecord.findUnique({
        where: {
          unique_user_daily_attendance: {
            userId,
            attendanceDate: yesterdayDate,
          },
        },
        include: {
          sessions: { take: 1 },
        },
      });

      const scheduledEnd = createAsiaKolkataDateTime(
        yesterdayStr,
        yesterdayShift.shiftDefinition.endTime,
        true,
      );
      const graceMs =
        (yesterdayShift.shiftDefinition.autoCloseGraceMinutes ?? 60) *
        60 *
        1000;
      const cutoff = new Date(scheduledEnd.getTime() + graceMs);

      if (
        (!yesterdayRecord || yesterdayRecord.sessions.length === 0) &&
        now.getTime() <= cutoff.getTime()
      ) {
        attendanceDateStr = yesterdayStr;
      }
    }

    const attendanceDate = parseDateOnly(attendanceDateStr);
    const activeShift = await this.shiftsService.getEffectiveShiftForDate(
      userId,
      attendanceDate,
    );

    if (!activeShift) {
      throw new BadRequestException(
        `No active shift assignment found for attendance date ${attendanceDateStr}. Please contact HR.`,
      );
    }
    const shiftDef = activeShift.shiftDefinition;

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        // Level 1 Lock: EmployeeProfile
        await tx.$queryRaw`
          SELECT id FROM employee_profiles WHERE user_id = ${userId} FOR UPDATE
        `;

        // Check if AttendanceRecord exists for this date
        let record = await tx.attendanceRecord.findUnique({
          where: {
            unique_user_daily_attendance: {
              userId,
              attendanceDate,
            },
          },
          include: {
            sessions: true,
          },
        });

        if (!record) {
          const shiftStartTimeSnapshot = createAsiaKolkataDateTime(
            attendanceDateStr,
            shiftDef.startTime,
            false,
          );
          const shiftEndTimeSnapshot = createAsiaKolkataDateTime(
            attendanceDateStr,
            shiftDef.endTime,
            shiftDef.isOvernight,
          );

          record = await tx.attendanceRecord.create({
            data: {
              userId,
              shiftAssignmentId: activeShift.id,
              shiftDefinitionId: shiftDef.id,
              attendanceDate,
              status: AttendanceStatus.PENDING_RECONCILIATION,
              shiftStartTimeSnapshot,
              shiftEndTimeSnapshot,
              isOvernightSnapshot: shiftDef.isOvernight,
              halfDayThresholdSecondsSnapshot:
                shiftDef.halfDayThresholdMinutes * 60,
              fullDayThresholdSecondsSnapshot:
                shiftDef.fullDayThresholdMinutes * 60,
              overtimeThresholdSecondsSnapshot:
                shiftDef.overtimeThresholdMinutes * 60,
              allowMultipleSessionsSnapshot: shiftDef.allowMultipleSessions,
              breakPolicySnapshot: (() => {
                try {
                  const p = JSON.parse(shiftDef.breakPolicySnapshot);
                  p.autoCloseGraceMinutes = shiftDef.autoCloseGraceMinutes ?? 30;
                  return JSON.stringify(p);
                } catch {
                  return shiftDef.breakPolicySnapshot;
                }
              })(),
            },
            include: {
              sessions: true,
            },
          });
        } else {
          // Enforce multi-session rule using the immutable daily snapshot
          if (
            !record.allowMultipleSessionsSnapshot &&
            record.sessions.length > 0
          ) {
            throw new ConflictException(
              'Multiple attendance sessions are not permitted for this shift on this date.',
            );
          }
        }

        // Concurrency double-check under lock
        const activeUnderLock = await tx.attendanceSession.findFirst({
          where: { userId, status: AttendanceSessionStatus.ACTIVE },
        });
        if (activeUnderLock) {
          throw new ConflictException(
            'An active attendance session already exists.',
          );
        }

        // Create AttendanceSession
        const session = await tx.attendanceSession.create({
          data: {
            attendanceRecordId: record.id,
            userId,
            rawCheckInAt: now,
            checkInAt: now,
            status: AttendanceSessionStatus.ACTIVE,
          },
        });

        return { record, session };
      });

      await this.auditService.logAudit({
        actorUserId: actorUserId ?? userId,
        action: AuditAction.CREATE,
        module: 'ATTENDANCE',
        entityType: 'AttendanceSession',
        entityId: result.session.id,
        newValues: {
          userId,
          checkInAt: now.toISOString(),
          attendanceDate: attendanceDateStr,
          location: dto.location,
        },
      });

      return {
        session: result.session,
        record: {
          id: result.record.id,
          attendanceDate: formatDateOnly(result.record.attendanceDate),
          status: result.record.status,
          shiftDefinition: {
            code: shiftDef.code,
            name: shiftDef.name,
            startTime: shiftDef.startTime,
            endTime: shiftDef.endTime,
          },
        },
      };
    } catch (error: any) {
      if (
        error.code === 'P2002' &&
        (error.meta?.target?.includes('active_session_user_id') ||
          error.meta?.target?.includes('unique_active_session_per_user'))
      ) {
        throw new ConflictException(
          'Concurrent active session detected. You already have an active session.',
        );
      }
      throw error;
    }
  }
}
