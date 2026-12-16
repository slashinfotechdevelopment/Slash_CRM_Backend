export const catalogOfferingsRoutes = {
  prefix: "catalog/offerings",
  archivedPath: "archived",
  archivedDetailPath: "archived/:id",
  detailPath: ":id",
  updatePath: ":id",
  statusPath: ":id/status",
  mapTechnologiesPath: ":id/technologies",
  archivePath: ":id",
  restorePath: ":id/restore",
} as const;
