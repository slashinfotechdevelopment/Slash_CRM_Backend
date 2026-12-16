export const userAccountsRoutes = {
  createPermission: "users.create",
  findAllPermission: "users.view",
  getMePath: "me",
  updateMePath: "me",
  findOnePath: ":id",
  findOnePermission: "users.view",
  updatePath: ":id",
  updatePermission: "users.update",
  updateStatusPath: ":id/status",
  updateStatusPermission: "users.update",
} as const;
