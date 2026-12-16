import { ConflictException } from '@nestjs/common';
import type { CourseDetail, InternshipDetail } from '../../../generated/prisma/client';
import type { ProgramKind } from '../services/catalog-course-queries.service';
import type { UpdateCourseDto } from '../dto/courses.dto';
import type { UpdateInternshipDto } from '../dto/internships.dto';

export function programFields(kind: ProgramKind, input: UpdateCourseDto | UpdateInternshipDto) {
  const { title, categoryId, departmentId, shortDescription, description, certificateAvailable, displayOrder,
    objectives, learningOutcomes, eligibility, prerequisites, targetAudience, demoVideoUrl } = input;
  const common = { objectives, learningOutcomes, eligibility, prerequisites, targetAudience, demoVideoUrl };
  const shared = { title, categoryId, departmentId, shortDescription, description, certificateAvailable, displayOrder };
  if (kind === 'course') {
    const { courseMode, demoAvailable, demoClassInformation } = input as UpdateCourseDto;
    return { shared, detail: { ...common, courseMode, demoAvailable, demoClassInformation } };
  }
  const { mode, qualifications, requiredSkills, responsibilities, demoDescription, orientation } = input as UpdateInternshipDto;
  return { shared, detail: { ...common, mode, qualifications, requiredSkills, responsibilities, demoDescription, orientation } };
}

export function validateProgramDetails(kind: ProgramKind, detail: Partial<CourseDetail & InternshipDetail>) {
  if (kind === 'internship') {
    if (!detail.mode) throw new ConflictException('Select an internship delivery mode before activation.');
    return;
  }
  if (!detail.courseMode) throw new ConflictException('Select a default course training mode before activation.');
  if (detail.demoAvailable && !detail.demoVideoUrl && !detail.demoClassInformation?.trim())
    throw new ConflictException('Add demo information or a demo URL before advertising an available demo.');
}
