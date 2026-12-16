export const quotationsRoutes = {
  prefix: "quotations",
  pendingPath: "pending-approvals",
  lookupPath: "lookups",
  previewPath: "preview",
  detailPath: ":id",
  updatePath: ":id",
  previewUpdatePath: ":id/preview",
  transitionPath: ":id/actions/:action",
  costsPath: ":id/costs",
  saveCostsPath: ":id/costs",
} as const;
