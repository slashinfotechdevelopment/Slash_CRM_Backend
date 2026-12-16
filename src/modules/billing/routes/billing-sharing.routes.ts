export const billingSharingRoutes = {
  prefix: "billing/documents/:id/shares",
  revokePath: ":link",
  prefix2: "public/documents/billing",
  pdfPath: "pdf",
} as const;
