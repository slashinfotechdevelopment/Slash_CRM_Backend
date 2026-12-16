export const catalogCoursesRoutes = {
  prefix: "catalog/courses",
  listArchivedCoursesPath: "archived",
  getArchivedCoursePath: "archived/:id",
  getCoursePath: ":id",
  updateCoursePath: ":id",
  changeCourseStatusPath: ":id/status",
  replaceCourseTechnologiesPath: ":id/technologies",
  archiveCoursePath: ":id",
  restoreCoursePath: ":id/restore",
} as const;
