export const leadBusinessConversionRoutes = {
  prefix: "leads",
  convertPath: ":id/convert",
  convertPermission: "leads.update",
  reconcilePath: ":id/reconcile-conversion",
  reconcilePermission: "leads.update",
  clientsPath: ":id/conversion/clients",
} as const;
