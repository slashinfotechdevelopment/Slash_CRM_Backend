export const catalogInternshipsRoutes = {
  prefix: "catalog/internships",
  listArchivedInternshipsPath: "archived",
  getArchivedInternshipPath: "archived/:id",
  getInternshipPath: ":id",
  updateInternshipPath: ":id",
  changeInternshipStatusPath: ":id/status",
  replaceInternshipTechnologiesPath: ":id/technologies",
  archiveInternshipPath: ":id",
  restoreInternshipPath: ":id/restore",
} as const;
