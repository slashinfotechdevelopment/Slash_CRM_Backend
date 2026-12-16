export const paymentsRoutes = {
  prefix: "payments",
  lookupsPath: "lookups",
  relatedPath: "related/:kind/:entityId",
  invoiceSummaryPath: "invoices/:invoiceId/summary",
  detailPath: ":id",
  updateDraftPath: ":id",
  uploadEvidencePath: ":id/evidence",
  downloadEvidencePath: ":id/evidence/download",
  transitionPath: ":id/actions/:action",
  allocatePath: ":id/allocate",
  autoAllocatePath: ":id/auto-allocate-oldest",
  releasePath: ":id/release",
} as const;
