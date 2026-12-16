export const projectDocumentsRoutes = {
  prefix: "projects/:id/documents",
  uploadDeliverablePath: "deliverables/:deliverable",
  uploadExpensePath: "expenses/:expense",
  downloadPath: ":document",
} as const;
