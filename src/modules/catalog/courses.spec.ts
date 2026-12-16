import { ConflictException, ForbiddenException } from '@nestjs/common';
import {
  AuditAction,
  CatalogStatus,
  OfferingType,
} from '../../generated/prisma/enums';
import { CourseQueryDto } from './dto/courses.dto';

import { actor, course, info, newCourse, setup } from './utils/course-test-fixture.util';

describe('Course catalog Phase 8.2', () => {
  it('creates a draft common offering and its detail using CRS and audits in one transaction', async () => {
    const { courses, tx } = setup();
    await courses.create({ ...newCourse, technologyIds: ['tech'] }, actor);
    expect(tx.serviceOffering.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'COURSE',
        status: 'DRAFT',
        code: 'CRS001',
      }),
    });
    expect(tx.courseDetail.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        offeringId: course.id,
        courseMode: info.courseMode,
      }),
    });
    expect(tx.offeringTechnology.createMany).toHaveBeenCalledWith({
      data: [{ offeringId: 'course', technologyId: 'tech' }],
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ entityType: 'COURSE', action: 'CREATE' }),
    });
  });

  it('uses department and archived predicates for list and count, and retains type isolation for technology mapping', async () => {
    const { courses, offerings, tx } = setup();
    await courses.list(new CourseQueryDto(), actor, true);
    const [[{ where }]] = tx.serviceOffering.count.mock.calls;
    expect(where).toMatchObject({
      type: 'COURSE',
      deletedAt: { not: null },
      AND: [
        { OR: [{ departmentId: { in: ['dep'] } }] },
        { OR: [{ departmentId: { in: ['dep'] } }] },
      ],
    });
    expect(tx.serviceOffering.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    await offerings.mapTechnologies(
      'course',
      ['tech'],
      actor,
      OfferingType.COURSE,
    );
    expect(tx.serviceOffering.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ type: 'COURSE' }),
      }),
    );
  });

  it('updates details, rejects out-of-scope moves and activates without requiring a plan', async () => {
    const { courses, tx } = setup();
    await expect(
      courses.update('course', { departmentId: 'other' }, actor),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await courses.update('course', { objectives: 'Learn' }, actor);
    expect(tx.courseDetail.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ objectives: 'Learn' }),
      }),
    );
    await courses.transition(
      'course',
      actor,
      AuditAction.STATUS_CHANGE,
      CatalogStatus.ACTIVE,
    );
    expect(tx.serviceOffering.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { status: 'ACTIVE', updatedById: actor.sub },
      }),
    );
    expect(tx.offeringPlan.count).not.toHaveBeenCalled();
    tx.department.findFirst.mockResolvedValue(null);
    await expect(
      courses.transition(
        'course',
        actor,
        AuditAction.STATUS_CHANGE,
        CatalogStatus.ACTIVE,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('archives without changing status and enforces course and plan dependencies before archiving', async () => {
    const { courses, plans, tx } = setup();
    tx.offeringPlan.count.mockResolvedValueOnce(1);
    await expect(
      courses.transition('course', actor, AuditAction.DELETE),
    ).rejects.toBeInstanceOf(ConflictException);
    tx.courseSyllabusModule.count.mockResolvedValueOnce(1);
    await expect(
      plans.transition('course', 'plan', actor, AuditAction.DELETE),
    ).rejects.toBeInstanceOf(ConflictException);
    await courses.transition('course', actor, AuditAction.DELETE);
    expect(tx.serviceOffering.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          deletedAt: expect.any(Date),
          deletedById: actor.sub,
          updatedById: actor.sub,
        },
      }),
    );
    await courses.transition('course', actor, AuditAction.RESTORE);
    expect(tx.serviceOffering.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { deletedAt: null, deletedById: null, updatedById: actor.sub },
      }),
    );
  });
});
