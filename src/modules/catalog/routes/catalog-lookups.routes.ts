export const catalogLookupsRoutes = {
  prefix: "catalog/lookups",
  categoriesPath: "categories",
  technologiesPath: "technologies",
  developmentPath: "offerings",
  departmentsPath: "departments",
  selectCoursesPath: "courses",
  selectCoursePlansPath: "courses/:courseId/plans",
  internshipLookupPath: "internships",
  internshipPlanLookupPath: "internships/:id/plans",
} as const;
