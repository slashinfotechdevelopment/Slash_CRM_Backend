export const catalogCoursePlansRoutes = {
  prefix: "catalog/courses/:courseId/plans",
  listArchivedCoursePlansPath: "archived",
  getArchivedCoursePlanPath: "archived/:id",
  getCoursePlanPath: ":id",
  updateCoursePlanPath: ":id",
  changeCoursePlanStatusPath: ":id/status",
  archiveCoursePlanPath: ":id",
  restoreCoursePlanPath: ":id/restore",
} as const;
