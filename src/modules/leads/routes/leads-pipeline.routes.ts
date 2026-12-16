export const leadsPipelineRoutes = {
  prefix: "leads",
  getStagesPath: "pipeline/stages",
  getStagesPermission: "leads.view",
  getSummaryMetricsPath: "metrics/summary",
  getSummaryMetricsPermission: "leads.view",
  getPipelineMetricsPath: "metrics/pipeline",
  getPipelineMetricsPermission: "leads.view",
} as const;
