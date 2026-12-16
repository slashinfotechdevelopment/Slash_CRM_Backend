import { BadRequestException, NotFoundException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AttendanceAccessService } from './attendance-access.service';
import { AttendanceCalculationService } from './attendance-calculation.service';

@Injectable()
export class AttendanceRecordRecalculationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: AttendanceAccessService,
    private readonly calculationService: AttendanceCalculationService,
  ) {}

  /**
   * Triggers deterministic recalculation of an attendance record with data scope enforcement.
   */
  async recalculateRecord(recordId: string, actorUserId: string, actorUserType: string, options: { isReconciled?: boolean } = {}) {
    const record = await this.prisma.attendanceRecord.findUnique({
      where: { id: recordId },
      include: {
        shiftDefinition: {
          select: { autoCloseGraceMinutes: true },
        },
      },
    });

    if (!record) {
      throw new NotFoundException(
        `Attendance record with ID "${recordId}" not found.`,
      );
    }

    await this.accessService.assertSupervisorAccess(
      record.userId,
      actorUserId,
      actorUserType,
      'attendance.manage_shifts',
    );

    // If client attempts to finalize attendance reconciliation (isReconciled: true):
    if (options.isReconciled) {
      await this.accessService.assertSupervisorAccess(
        record.userId, actorUserId, actorUserType, 'attendance.resolve_incident',
        { requirePermissionForSelf: true },
      );

      // 2. Cutoff validation: Server-authoritative time must have elapsed past cutoff
      const now = new Date();
      const autoCloseGraceMinutes =
        record.shiftDefinition?.autoCloseGraceMinutes ?? 30;
      const cutoffTimestamp = new Date(
        record.shiftEndTimeSnapshot.getTime() +
        autoCloseGraceMinutes * 60 * 1000,
      );
      if (now.getTime() < cutoffTimestamp.getTime()) {
        throw new BadRequestException(
          'Reconciliation cutoff has not elapsed for this shift. Premature reconciliation is not permitted.',
        );
      }
    }

    return this.calculationService.recalculateAndPersist(recordId, {
      isReconciled: options.isReconciled,
      actorUserId,
    });
  }
}
