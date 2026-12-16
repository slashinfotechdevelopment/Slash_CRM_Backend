export const clientChildrenRoutes = {
  prefix: "clients/:id",
  createContactPath: "contacts",
  updateContactPath: "contacts/:childId",
  createAddressPath: "addresses",
  updateAddressPath: "addresses/:childId",
  createAssignmentPath: "assignments",
  updateAssignmentPath: "assignments/:childId",
  listPath: ":kind",
  archivePath: ":kind/:childId",
  restorePath: ":kind/:childId/restore",
  statusPath: ":kind/:childId/status",
} as const;
