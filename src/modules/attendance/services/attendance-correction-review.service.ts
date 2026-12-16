import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../../common/audit/audit.service';
import { AttendanceAccessService } from './attendance-access.service';
import { AttendanceCalculationService } from './attendance-calculation.service';
import { AttendanceCorrectionStatus, AuditAction, VerificationOutcome } from '../../../generated/prisma/enums';
import { ApproveCorrectionRequestDto } from '../dto/approve-correction-request.dto';
import { RejectCorrectionRequestDto } from '../dto/reject-correction-request.dto';
import { hasStrictOverlap, TimeInterval } from '../utils/attendance-interval.util';
import { AttendanceCorrectionSessionRepository } from '../repositories/attendance-correction-session.repository';
import { formatCorrectionRequest } from '../utils/attendance-correction-projection.util';

@Injectable()
export class AttendanceCorrectionReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly accessService: AttendanceAccessService,
    private readonly calculationService: AttendanceCalculationService,
    private readonly correctionSession: AttendanceCorrectionSessionRepository,
  ) {}

  /**
   * Approves a pending correction request under the 8-level lock hierarchy, applies the
   * corrected timestamps transactionally, and triggers deterministic recalculation.
   */
  async approveRequest(
    requestId: string,
    actorUserId: string,
    actorUserType: string,
    dto: ApproveCorrectionRequestDto = {},
  ) {
    const request = await this.prisma.attendanceCorrectionRequest.findUnique({
      where: { id: requestId },
      include: {
        attendanceRecord: true,
      },
    });

    if (!request) {
      throw new NotFoundException(
        `Attendance correction request "${requestId}" not found.`,
      );
    }

    // 1. Strict Anti-Self-Approval Invariant
    if (request.userId === actorUserId) {
      throw new ForbiddenException(
        'Self-approval of attendance correction requests is strictly prohibited.',
      );
    }

    // 2. Data Scope Authorization
    await this.accessService.assertSupervisorAccess(
      request.userId,
      actorUserId,
      actorUserType,
      'attendance.approve_correction',
    );

    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      // 3. Monotonically acquire pessimistic locks:
      // Level 3 (Record) -> Level 4 (CorrectionRequest) -> Level 5 (Overtime) -> Level 7 (Session) -> Level 8 (Break)
      await this.calculationService.acquireHierarchyLocks(
        tx,
        request.attendanceRecordId,
        request.userId,
        request.attendanceRecord.attendanceDate,
      );

      // Re-read request state under lock
      const current = await tx.attendanceCorrectionRequest.findUniqueOrThrow({
        where: { id: requestId },
        include: { session: true },
      });

      if (current.status !== AttendanceCorrectionStatus.PENDING) {
        throw new BadRequestException(
          `Correction request is no longer pending (current status: ${current.status}).`,
        );
      }

      const { correctedSessionId, previousValues, newValues } = await this.correctionSession.apply(tx, current, request);

      // 5. Check for session overlap on this record after correction
      const allSessions = await tx.attendanceSession.findMany({
        where: { attendanceRecordId: request.attendanceRecordId },
      });
      const completedIntervals: TimeInterval[] = allSessions
        .filter((s) => s.checkInAt && s.checkOutAt)
        .map((s) => ({
          start: new Date(s.checkInAt!.getTime()),
          end: new Date(s.checkOutAt!.getTime()),
        }));

      if (hasStrictOverlap(completedIntervals)) {
        throw new BadRequestException(
          'Applying this correction would result in overlapping attendance sessions on this date.',
        );
      }

      // 6. Record Evidence Verification
      const clientRef = (current.evidenceMetadata as any)?.evidenceReference;
      const evidenceRef =
        dto.evidenceReference ||
        clientRef ||
        'Supervisor verified external operational records';

      let outcome = dto.evidenceOutcome ?? VerificationOutcome.VERIFIED;
      // Prevent false verification claim: If reviewer asserts VERIFIED but neither client provided evidence
      // nor reviewer provided an independent evidence reference or explanatory verification notes, downgrade to INCONCLUSIVE.
      if (
        outcome === VerificationOutcome.VERIFIED &&
        !dto.evidenceReference &&
        !clientRef &&
        !dto.verificationNotes
      ) {
        outcome = VerificationOutcome.INCONCLUSIVE;
      }

      const notes =
        dto.verificationNotes ||
        dto.managerNotes ||
        (outcome === VerificationOutcome.VERIFIED
          ? 'Correction approved with verified evidence.'
          : 'Approved with inconclusive external evidence.');

      const verification = await tx.attendanceEvidenceVerification.upsert({
        where: { correctionRequestId: requestId },
        create: {
          correctionRequestId: requestId,
          reviewerUserId: actorUserId,
          evidenceReference: evidenceRef,
          outcome,
          verificationNotes: notes,
          verifiedAt: now,
        },
        update: {
          reviewerUserId: actorUserId,
          evidenceReference: evidenceRef,
          outcome,
          verificationNotes: notes,
          verifiedAt: now,
        },
      });

      // 7. Update Correction Request status to APPROVED
      const updatedRequest = await tx.attendanceCorrectionRequest.update({
        where: { id: requestId },
        data: {
          attendanceSessionId: correctedSessionId,
          status: AttendanceCorrectionStatus.APPROVED,
          reviewedByUserId: actorUserId,
          reviewedAt: now,
          managerNotes: dto.managerNotes || 'Approved by reviewer',
        },
        include: {
          session: true,
          evidenceVerification: true,
        },
      });

      // 8. Trigger Deterministic Recalculation (with skipLocking: true since locks are held)
      const { record: recalculatedRecord, result: calcResult } =
        await this.calculationService.recalculateAndPersist(
          request.attendanceRecordId,
          { actorUserId, skipLocking: true },
          tx,
        );

      return {
        updatedRequest,
        recalculatedRecord,
        calcResult,
        verification,
        previousValues,
        newValues,
      };
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceCorrectionRequest',
      entityId: requestId,
      oldValues: {
        status: AttendanceCorrectionStatus.PENDING,
        ...result.previousValues,
      },
      newValues: {
        status: AttendanceCorrectionStatus.APPROVED,
        reviewedByUserId: actorUserId,
        reviewedAt: now.toISOString(),
        managerNotes: dto.managerNotes,
        ...result.newValues,
      },
    });

    return formatCorrectionRequest(result.updatedRequest);
  }

  /**
   * Rejects a pending correction request under Level 4 lock and records evidence outcome.
   */
  async rejectRequest(
    requestId: string,
    actorUserId: string,
    actorUserType: string,
    dto: RejectCorrectionRequestDto,
  ) {
    const request = await this.prisma.attendanceCorrectionRequest.findUnique({
      where: { id: requestId },
    });
    if (!request) {
      throw new NotFoundException(
        `Attendance correction request "${requestId}" not found.`,
      );
    }

    // 1. Strict Anti-Self-Review Invariant
    if (request.userId === actorUserId) {
      throw new ForbiddenException(
        'Self-review or rejection of own correction requests is strictly prohibited.',
      );
    }

    // 2. Data Scope Authorization
    await this.accessService.assertSupervisorAccess(
      request.userId,
      actorUserId,
      actorUserType,
      'attendance.approve_correction',
    );

    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      // Level 4 Lock: AttendanceCorrectionRequest
      await tx.$queryRaw`
        SELECT id FROM attendance_correction_requests WHERE id = ${requestId} FOR UPDATE
      `;

      const current = await tx.attendanceCorrectionRequest.findUniqueOrThrow({
        where: { id: requestId },
      });

      if (current.status !== AttendanceCorrectionStatus.PENDING) {
        throw new BadRequestException(
          `Correction request is no longer pending (current status: ${current.status}).`,
        );
      }

      // Record Evidence Verification outcome
      const evidenceRef =
        (current.evidenceMetadata as any)?.evidenceReference || 'Evidence review';
      const outcome = dto.evidenceOutcome ?? VerificationOutcome.REJECTED;
      const effectiveManagerNotes = (
        dto.managerNotes ||
        dto.rejectionReason ||
        dto.reason ||
        dto.remarks ||
        dto.notes ||
        ''
      ).trim();
      const notes =
        dto.verificationNotes ||
        effectiveManagerNotes ||
        'Correction request rejected by supervisor.';

      await tx.attendanceEvidenceVerification.upsert({
        where: { correctionRequestId: requestId },
        create: {
          correctionRequestId: requestId,
          reviewerUserId: actorUserId,
          evidenceReference: evidenceRef,
          outcome,
          verificationNotes: notes,
          verifiedAt: now,
        },
        update: {
          reviewerUserId: actorUserId,
          evidenceReference: evidenceRef,
          outcome,
          verificationNotes: notes,
          verifiedAt: now,
        },
      });

      // Update request status to REJECTED
      return tx.attendanceCorrectionRequest.update({
        where: { id: requestId },
        data: {
          status: AttendanceCorrectionStatus.REJECTED,
          reviewedByUserId: actorUserId,
          reviewedAt: now,
          managerNotes: effectiveManagerNotes || 'Rejected.',
        },
        include: {
          session: true,
          evidenceVerification: true,
        },
      });
    });

    await this.auditService.logAudit({
      actorUserId,
      action: AuditAction.UPDATE,
      module: 'ATTENDANCE',
      entityType: 'AttendanceCorrectionRequest',
      entityId: requestId,
      oldValues: { status: AttendanceCorrectionStatus.PENDING },
      newValues: {
        status: AttendanceCorrectionStatus.REJECTED,
        reviewedByUserId: actorUserId,
        reviewedAt: now.toISOString(),
        managerNotes: dto.managerNotes,
      },
    });

    return formatCorrectionRequest(result);
  }
}
