export const catalogMastersRoutes = {
  prefix: "catalog/:master",
  archivedPath: "archived",
  archivedDetailPath: "archived/:id",
  detailPath: ":id",
  updatePath: ":id",
  statusPath: ":id/status",
  archivePath: ":id",
  restorePath: ":id/restore",
} as const;
