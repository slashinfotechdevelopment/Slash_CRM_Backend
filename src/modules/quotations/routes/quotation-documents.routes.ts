export const quotationDocumentsRoutes = {
  prefix: "quotations/:id/revisions/:revision/document",
  downloadPath: "pdf",
  previewPath: "preview",
  renderPath: "render",
} as const;
