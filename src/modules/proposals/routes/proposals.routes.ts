export const proposalsRoutes = {
  prefix: "proposals",
  lookupPath: "lookups",
  outlinesPath: "outlines",
  detailPath: ":id",
  savePath: ":id",
  actionPath: ":id/actions/:action",
  downloadPath: ":id/revisions/:revision/pdf",
  renderPath: ":id/revisions/:revision/:action",
} as const;
