export const trainingQueriesRoutes = {
  prefix: "training",
  lookupsPath: "lookups",
  profilesPath: "participants",
  profilePath: "participants/:id",
  relatedPath: "related/:entity/:id",
} as const;
