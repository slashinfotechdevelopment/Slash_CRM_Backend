export const catalogAssignmentsRoutes = {
  prefix: "catalog/:kind/:offeringId/assignments",
  historyPath: "history",
  eligiblePath: "eligible",
  createPath: ":responsibility",
  updatePath: ":responsibility/:assignmentId",
  statusPath: ":responsibility/:assignmentId/status",
  primaryPath: ":responsibility/:assignmentId/primary",
  archivePath: ":responsibility/:assignmentId",
  restorePath: ":responsibility/:assignmentId/restore",
} as const;
