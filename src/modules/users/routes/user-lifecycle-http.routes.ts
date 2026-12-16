export const userLifecycleRoutes = {
  removePath: ":id",
  removePermission: "users.delete",
  restoreByIdentifierPath: "restore",
  restoreByIdentifierPermission: "users.delete",
  restorePath: ":id/restore",
  restorePermission: "users.delete",
  replaceRolesPath: ":id/roles",
  replaceRolesPermission: "roles.assign",
  addRolesPath: ":id/roles",
  addRolesPermission: "roles.assign",
  removeRolePath: ":id/roles/:roleId",
  removeRolePermission: "roles.assign",
} as const;
