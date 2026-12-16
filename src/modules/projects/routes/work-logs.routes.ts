export const workLogsRoutes = {
  prefix: "work-logs",
  pendingPath: "review",
  activePath: "active",
  startPath: "timers",
  ratePath: "cost-rates",
  ratesPath: "cost-rates/:employee",
  editPath: ":id",
  submitPath: ":id/submit",
  reviewPath: ":id/review",
  correctPath: ":id/correct",
  reconcilePath: ":id/reconcile-timer",
  timerPath: ":id/timer",
} as const;
