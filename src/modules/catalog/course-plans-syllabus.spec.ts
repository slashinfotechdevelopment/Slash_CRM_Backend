import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import {
  AuditAction,
  CatalogStatus,
  PermissionEffect,
} from '../../generated/prisma/enums';
import { completeSyllabusOrder } from './services/catalog-course-syllabus.service';
import { CreateCourseDto, CreateCoursePlanDto } from './dto/courses.dto';

import { actor, newCourse, newPlan, plan, setup } from './utils/course-test-fixture.util';

describe('Course plans, syllabus and validation', () => {
  it('creates separate drafts, uses PLN, scopes every child lookup and supports activation', async () => {
    const { plans, tx } = setup();
    await plans.create('course', newPlan, actor);
    tx.offeringPlan.create.mockResolvedValueOnce({
      ...plan,
      id: 'advanced',
      code: 'PLN002',
      durationValue: 3,
    });
    tx.businessCodeSequence.findUniqueOrThrow.mockResolvedValueOnce({
      lastNumber: 2,
    });
    await plans.create(
      'course',
      { ...newPlan, title: 'Advanced', durationValue: 3 },
      actor,
    );
    expect(tx.offeringPlan.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        code: 'PLN002',
        offeringId: 'course',
        status: 'DRAFT',
        durationValue: 3,
      }),
    });
    await plans.transition(
      'course',
      'plan',
      actor,
      AuditAction.STATUS_CHANGE,
      CatalogStatus.ACTIVE,
    );
    expect(tx.offeringPlan.findFirst).toHaveBeenCalledWith({
      where: { id: 'plan', offeringId: 'course', deletedAt: null },
    });
    tx.offeringPlan.findFirst.mockResolvedValueOnce(null);
    await expect(
      plans.detail('course', 'foreign', actor),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('uses an explicitly empty override and otherwise inherits the entire default syllabus', async () => {
    const { syllabus, tx } = setup();
    expect(await syllabus.effective('course', 'plan', actor)).toEqual({
      source: 'COURSE',
      modules: [],
    });
    expect(tx.courseSyllabusModule.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { courseId: 'course', planId: null, deletedAt: null },
      }),
    );
    tx.offeringPlan.findFirst.mockResolvedValueOnce({
      ...plan,
      syllabusOverride: true,
    });
    expect(await syllabus.effective('course', 'plan', actor)).toEqual({
      source: 'PLAN',
      modules: [],
    });
    expect(tx.courseSyllabusModule.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { courseId: 'course', planId: 'plan', deletedAt: null },
      }),
    );
  });

  it('locks the course and stages occupied sibling positions within one reorder transaction', async () => {
    const { syllabus, tx, transaction } = setup();
    tx.courseSyllabusModule.findMany.mockResolvedValueOnce([
      { id: 'a', position: 0 },
      { id: 'b', position: 1 },
    ]);
    await syllabus.reorder({ courseId: 'course' }, ['b', 'a'], actor);
    expect(tx.$queryRaw).toHaveBeenCalledWith(
      expect.arrayContaining([expect.stringContaining('FOR UPDATE')]),
      'course',
      'COURSE',
    );
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    expect(tx.$executeRaw.mock.calls.map((call) => call[2].values)).toEqual([
      ['b', -1, 'a', -2],
      ['b', 0, 'a', 1],
    ]);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
    expect(completeSyllabusOrder([{ id: 'a' }, { id: 'b' }], ['a', 'a'])).toBe(
      false,
    );
  });

  it('enforces explicit DENY and propagates mandatory audit failure', async () => {
    const { courses, tx } = setup();
    tx.userPermission.findFirst.mockResolvedValueOnce({
      effect: PermissionEffect.DENY,
    });
    await expect(courses.create(newCourse, actor)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    tx.auditLog.create.mockRejectedValueOnce(new Error('History unavailable'));
    await expect(courses.create(newCourse, actor)).rejects.toThrow(
      'History unavailable',
    );
  });

  it('validates purpose-specific DTO fields before calling business services', async () => {
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    await expect(
      pipe.transform(
        { ...newCourse, demoVideoUrl: 'ftp://example.com/file' },
        { type: 'body', metatype: CreateCourseDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { ...newPlan, durationValue: 0 },
        { type: 'body', metatype: CreateCoursePlanDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { ...newPlan, finalPayableAmount: '1.00' },
        { type: 'body', metatype: CreateCoursePlanDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { ...newPlan, fee: 2 },
        { type: 'body', metatype: CreateCoursePlanDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
