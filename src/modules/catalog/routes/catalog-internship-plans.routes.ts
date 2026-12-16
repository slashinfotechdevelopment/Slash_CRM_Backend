export const catalogInternshipPlansRoutes = {
  prefix: "catalog/internships/:internshipId/plans",
  listArchivedInternshipPlansPath: "archived",
  getArchivedInternshipPlanPath: "archived/:id",
  getInternshipPlanPath: ":id",
  updateInternshipPlanPath: ":id",
  changeInternshipPlanStatusPath: ":id/status",
  archiveInternshipPlanPath: ":id",
  restoreInternshipPlanPath: ":id/restore",
} as const;
