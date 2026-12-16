export const permissionsRoutes = {
  prefix: "permissions",
  createPermission: "permissions.assign",
  findAllPermission: "permissions.view",
  findGroupedByModulePath: "modules",
  findGroupedByModulePermission: "permissions.view",
  findOnePath: ":id",
  findOnePermission: "permissions.view",
  updatePath: ":id",
  updatePermission: "permissions.assign",
  removePath: ":id",
  removePermission: "permissions.assign",
} as const;
