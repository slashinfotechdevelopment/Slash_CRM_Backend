export const changeOrdersRoutes = {
  listPath: "change-orders",
  detailPath: "change-orders/:id",
  createPath: "projects/:id/change-orders",
  choicesPath: "projects/:id/change-orders/choices",
  previewPath: "projects/:id/change-orders/preview",
  updatePath: "change-orders/:id",
  actionPath: "change-orders/:id/actions",
  draftPath: "change-orders/:id/preview-pdf",
  renderPath: "change-orders/:id/revisions/:revision/render",
  pdfPath: "change-orders/:id/revisions/:revision/pdf",
} as const;
