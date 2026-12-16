export const leadsActivityRoutes = {
  prefix: "leads",
  createActivityPath: ":id/activities",
  createActivityPermission: "leads.update",
  getTimelinePath: ":id/timeline",
  getTimelinePermission: "leads.view",
  createFollowUpPath: ":id/follow-ups",
  createFollowUpPermission: "leads.update",
  getMyFollowUpsPath: "follow-ups/my",
  getMyFollowUpsPermission: "leads.view",
  updateFollowUpPath: "follow-ups/:id",
  updateFollowUpPermission: "leads.update",
} as const;
