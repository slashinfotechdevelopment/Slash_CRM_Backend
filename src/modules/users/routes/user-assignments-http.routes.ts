export const userAssignmentsRoutes = {
  replaceDepartmentsPath: ":id/departments",
  replaceDepartmentsPermission: "departments.update",
  replacePermissionsPath: ":id/permissions",
  replacePermissionsPermission: "permissions.assign",
  getEffectivePermissionsPath: ":id/permissions",
  getEffectivePermissionsPermission: "users.view",
} as const;
