export const adminDashboardRoutes = {
  prefix: "admin",
  getEmployeeActivityPath: "employees/activity",
  getEmployeeSessionsPath: "employees/:id/sessions",
  getEmployeeTasksPath: "employees/:id/tasks",
  getTasksSummaryPath: "tasks/summary",
  getLeadsSummaryPath: "leads/summary",
  getLeadsByEmployeePath: "leads/by-employee",
  getLeadsTrendPath: "leads/trend",
  getLeadsBySourcePath: "leads/by-source",
} as const;
