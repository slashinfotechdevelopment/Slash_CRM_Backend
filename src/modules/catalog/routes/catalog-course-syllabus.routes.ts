export const catalogCourseSyllabusRoutes = {
  prefix: "catalog/courses/:courseId",
  getEffectivePlanSyllabusPath: "plans/:planId/syllabus/effective",
  changePlanSyllabusOverridePath: "plans/:planId/syllabus/override",
} as const;
