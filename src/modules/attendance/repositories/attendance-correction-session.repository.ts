import { BadRequestException, Injectable } from '@nestjs/common';
import { AttendanceSessionStatus } from '../../../generated/prisma/enums';
import type { AttendanceCorrectionRequest, Prisma } from '../../../generated/prisma/client';

@Injectable()
export class AttendanceCorrectionSessionRepository {
  async apply(
    tx: Prisma.TransactionClient,
    current: Prisma.AttendanceCorrectionRequestGetPayload<{ include: { session: true } }>,
    request: Pick<AttendanceCorrectionRequest, 'attendanceRecordId' | 'userId'>,
  ) {
    // 4. Apply correction to session(s) or break
    let correctedSessionId = current.attendanceSessionId;
    let previousValues: any = {};
    let newValues: any = {};

    const breakCorr = (current.evidenceMetadata as any)?.breakCorrection;

    if (breakCorr) {
      // Case Break: Correct break start and end
      const targetBreak = await tx.attendanceBreak.findUniqueOrThrow({
        where: { id: breakCorr.attendanceBreakId },
      });

      const bStart = new Date(breakCorr.requestedBreakStartedAt);
      const bEnd = new Date(breakCorr.requestedBreakEndedAt);

      // Re-verify containment within session under lock
      if (current.attendanceSessionId) {
        const session = await tx.attendanceSession.findUniqueOrThrow({
          where: { id: current.attendanceSessionId },
        });
        const sIn = session.checkInAt ?? session.rawCheckInAt;
        const sOut = session.checkOutAt ?? session.rawCheckOutAt;
        if (
          !sIn ||
          !sOut ||
          sIn.getTime() > bStart.getTime() ||
          bEnd.getTime() > sOut.getTime()
        ) {
          throw new BadRequestException(
            'Corrected break must be fully contained within the attendance session.',
          );
        }
      }

      // Re-verify non-overlap with other breaks under lock
      const allBreaks = await tx.attendanceBreak.findMany({
        where: { attendanceRecordId: request.attendanceRecordId },
      });
      for (const eb of allBreaks) {
        if (eb.id !== targetBreak.id) {
          const ebEnd = eb.endedAt ?? new Date();
          if (eb.startedAt.getTime() < bEnd.getTime() && ebEnd.getTime() > bStart.getTime()) {
            throw new BadRequestException(
              'Corrected break interval overlaps with another existing break.',
            );
          }
        }
      }

      previousValues = {
        entityType: 'AttendanceBreak',
        breakId: targetBreak.id,
        startedAt: targetBreak.startedAt.toISOString(),
        endedAt: targetBreak.endedAt?.toISOString() ?? null,
      };

      await tx.attendanceBreak.update({
        where: { id: targetBreak.id },
        data: {
          startedAt: bStart,
          endedAt: bEnd,
        },
      });

      newValues = {
        entityType: 'AttendanceBreak',
        breakId: targetBreak.id,
        startedAt: bStart.toISOString(),
        endedAt: bEnd.toISOString(),
      };
    } else if (current.attendanceSessionId) {
      // Case A: Correct existing session
      const session = await tx.attendanceSession.findUniqueOrThrow({
        where: {
          unique_session_record_user_composite: {
            id: current.attendanceSessionId,
            attendanceRecordId: request.attendanceRecordId,
            userId: request.userId,
          },
        },
      });

      const effectiveCheckIn = current.requestedCheckInAt ?? session.checkInAt ?? session.rawCheckInAt;
      const effectiveCheckOut = current.requestedCheckOutAt ?? session.checkOutAt ?? session.rawCheckOutAt;

      if (effectiveCheckIn && effectiveCheckOut && effectiveCheckIn.getTime() >= effectiveCheckOut.getTime()) {
        throw new BadRequestException(
          'Corrected checkInAt must be strictly before checkOutAt.',
        );
      }

      const durationSeconds = effectiveCheckIn && effectiveCheckOut
        ? Math.max(0, Math.floor((effectiveCheckOut.getTime() - effectiveCheckIn.getTime()) / 1000))
        : null;

      previousValues = {
        entityType: 'AttendanceSession',
        sessionId: session.id,
        checkInAt: session.checkInAt?.toISOString() ?? null,
        checkOutAt: session.checkOutAt?.toISOString() ?? null,
      };

      await tx.attendanceSession.update({
        where: { id: session.id },
        data: {
          checkInAt: effectiveCheckIn,
          checkOutAt: effectiveCheckOut,
          durationSeconds,
          status: effectiveCheckIn && effectiveCheckOut
            ? AttendanceSessionStatus.COMPLETED
            : session.status,
        },
      });

      newValues = {
        entityType: 'AttendanceSession',
        sessionId: session.id,
        checkInAt: effectiveCheckIn?.toISOString() ?? null,
        checkOutAt: effectiveCheckOut?.toISOString() ?? null,
      };
    } else {
      // Case B: Create missing session (e.g. employee forgot check-in and checkout entirely)
      if (!current.requestedCheckInAt || !current.requestedCheckOutAt) {
        throw new BadRequestException(
          'Creating a missing session requires both requestedCheckInAt and requestedCheckOutAt.',
        );
      }

      if (current.requestedCheckInAt.getTime() >= current.requestedCheckOutAt.getTime()) {
        throw new BadRequestException(
          'requestedCheckInAt must be strictly before requestedCheckOutAt.',
        );
      }

      const durationSeconds = Math.max(
        0,
        Math.floor(
          (current.requestedCheckOutAt.getTime() - current.requestedCheckInAt.getTime()) / 1000,
        ),
      );

      const newSession = await tx.attendanceSession.create({
        data: {
          attendanceRecordId: request.attendanceRecordId,
          userId: request.userId,
          rawCheckInAt: current.requestedCheckInAt,
          checkInAt: current.requestedCheckInAt,
          rawCheckOutAt: current.requestedCheckOutAt,
          checkOutAt: current.requestedCheckOutAt,
          durationSeconds,
          status: AttendanceSessionStatus.COMPLETED,
        },
      });
      correctedSessionId = newSession.id;

      previousValues = {
        entityType: 'AttendanceSession',
        sessionId: null,
        createdSession: false,
      };

      newValues = {
        entityType: 'AttendanceSession',
        sessionId: newSession.id,
        checkInAt: current.requestedCheckInAt.toISOString(),
        checkOutAt: current.requestedCheckOutAt.toISOString(),
      };
    }
    return { correctedSessionId, previousValues, newValues };
  }
}
