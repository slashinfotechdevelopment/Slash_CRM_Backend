export const leadBusinessConversionRoutes = {
  prefix: "leads",
  convertPath: ":id/convert",
  convertPermission: "leads.update",
  reconcilePath: ":id/reconcile-conversion",
  reconcilePermission: "leads.update",
  dealsPath: ":id/conversion/deals",
  clientsPath: ":id/conversion/clients",
} as const;
