export const departmentsRoutes = {
  prefix: "departments",
  getDepartmentsPermission: "departments.view",
  getDepartmentByIdPath: ":id",
  getDepartmentByIdPermission: "departments.view",
  createDepartmentPermission: "departments.create",
  updateDepartmentPath: ":id",
  updateDepartmentPermission: "departments.update",
  deleteDepartmentPath: ":id",
  deleteDepartmentPermission: "departments.delete",
} as const;
