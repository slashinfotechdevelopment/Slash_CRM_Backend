export const userTypes = [
  {
    code: "SUPER_ADMIN",
    name: "Super Admin",
    description: "Highest-level system administrator",
  },
  {
    code: "EMPLOYEE",
    name: "Employee",
    description: "Internal company employee",
  },
];

// --------------------------------------------------
// 2. ROLES
// --------------------------------------------------

export const roles = [
  {
    code: "SUPER_ADMIN",
    name: "Super Admin",
    description: "Protected system-level administrator",
    isSystem: true,
  },
  {
    code: "ADMIN",
    name: "Admin",
    description: "General CRM administrator",
    isSystem: true,
  },
  {
    code: "HR",
    name: "HR",
    description: "Human resources management",
    isSystem: false,
  },
  {
    code: "DEVELOPER",
    name: "Developer",
    description: "Software development team",
    isSystem: false,
  },
  {
    code: "SALES",
    name: "Sales Executive",
    description: "Sales and lead management",
    isSystem: false,
  },
  {
    code: "PROJECT_MANAGER",
    name: "Project Manager",
    description: "Project and task management",
    isSystem: false,
  },
  {
    code: "ACCOUNTS",
    name: "Accounts",
    description: "Financial and invoice management",
    isSystem: false,
  },
  {
    code: "SUPPORT",
    name: "Support",
    description: "Customer support management",
    isSystem: false,
  },
];

// --------------------------------------------------
// 3. PERMISSIONS
// --------------------------------------------------

const modules: Record<string, string[]> = {
  dashboard: ["view"],

  users: ["view", "create", "update", "delete", "assign"],
  roles: ["view", "create", "update", "delete", "assign"],
  permissions: ["view", "assign"],
  departments: ["view", "create", "update", "delete"],

  leads: ["view", "create", "update", "delete", "assign"],
  clients: ["view", "create", "update", "delete"],
  deals: ["view", "create", "update", "delete", "approve"],

  quotations: ["view", "create", "update", "delete", "approve"],
  projects: ["view", "create", "update", "delete", "assign"],
  milestones: ["view", "create", "update", "delete"],
  tasks: [
    "view",
    "view_own",
    "create",
    "update",
    "delete",
    "assign",
    "reassign",
    "view_history",
    "manage_tags",
    "timer.play",
    "timer.pause",
    "timer.resume",
    "timer.stop",
    "timer.view_active",
    "time.view_own",
    "time.view",
    "time.view_summary",
    "time.correct",
    "time.review_correction",
    "submit",
    "review",
    "approve",
    "comment",
    "attachment",
  ],
  bugs: ["view", "create", "update", "delete", "assign"],

  invoices: ["view", "create", "update", "delete"],
  payments: ["view", "create", "update", "approve"],

  support: ["view", "create", "update", "delete", "assign"],
  maintenance: ["view", "create", "update", "delete"],

  reports: ["view", "export"],
  documents: ["view", "upload", "delete"],
  notifications: ["view", "create", "delete"],

  activity_logs: ["view"],
  audit_logs: ["view"],

  settings: ["view", "update"],

  attendance: [
    "view",
    "view_overtime",
    "view_wfh",
    "check_in",
    "check_out",
    "break_manage",
    "correct_own",
    "review_correction",
    "approve_correction",
    "request_overtime",
    "approve_overtime",
    "override_overtime_limit",
    "request_wfh",
    "approve_wfh",
    "manage_shifts",
    "resolve_incident",
    "reconcile",
    "view_anomalies",
    "force_reconcile",
  ],
};

export const permissions = Object.entries(modules).flatMap(
  ([module, actions]) =>
    actions.map((action) => ({
      code: `${module}.${action}`,
      name: `${module.replace(/_/g, " ")} ${action}`,
      module,
      action,
    })),
);

// --------------------------------------------------
// 4. DEFAULT DEPARTMENTS
// --------------------------------------------------

export const departments = [
  { code: "DEVELOPMENT", name: "Development" },
  { code: "HR", name: "Human Resources" },
  { code: "SALES", name: "Sales" },
  { code: "ACCOUNTS", name: "Accounts" },
  { code: "SUPPORT", name: "Support" },
  { code: "MANAGEMENT", name: "Management" },
];

// --------------------------------------------------
// 5. ROLE PERMISSION MAPPING
// --------------------------------------------------
