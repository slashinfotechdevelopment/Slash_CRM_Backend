# Catalog

Course and internship definitions, syllabus, plans, public selection and private catalog media.

Catalog controllers own transport. Dedicated assignment, plan, content, media and offering providers own their respective access and persistence boundaries.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/catalog-assignments.controller.ts`](controllers/catalog-assignments.controller.ts), [`controllers/catalog-course-plans.controller.ts`](controllers/catalog-course-plans.controller.ts), [`controllers/catalog-course-syllabus.controller.ts`](controllers/catalog-course-syllabus.controller.ts), [`controllers/catalog-courses.controller.ts`](controllers/catalog-courses.controller.ts), [`controllers/catalog-internship-plans.controller.ts`](controllers/catalog-internship-plans.controller.ts), [`controllers/catalog-internships.controller.ts`](controllers/catalog-internships.controller.ts), [`controllers/catalog-lookups.controller.ts`](controllers/catalog-lookups.controller.ts), [`controllers/catalog-masters.controller.ts`](controllers/catalog-masters.controller.ts), [`controllers/catalog-media.controller.ts`](controllers/catalog-media.controller.ts), [`controllers/catalog-offerings.controller.ts`](controllers/catalog-offerings.controller.ts) |
| Validated request contracts | [`dto/catalog-assignments.dto.ts`](dto/catalog-assignments.dto.ts), [`dto/catalog-media.dto.ts`](dto/catalog-media.dto.ts), [`dto/catalog.dto.ts`](dto/catalog.dto.ts), [`dto/courses.dto.ts`](dto/courses.dto.ts), [`dto/internships.dto.ts`](dto/internships.dto.ts) |
| Nest module registration, controller order and exports | [`catalog.module.ts`](catalog.module.ts) |
| Route and permission declarations | [`routes/catalog-assignments.routes.ts`](routes/catalog-assignments.routes.ts), [`routes/catalog-course-plans.routes.ts`](routes/catalog-course-plans.routes.ts), [`routes/catalog-course-syllabus.routes.ts`](routes/catalog-course-syllabus.routes.ts), [`routes/catalog-courses.routes.ts`](routes/catalog-courses.routes.ts), [`routes/catalog-internship-plans.routes.ts`](routes/catalog-internship-plans.routes.ts), [`routes/catalog-internships.routes.ts`](routes/catalog-internships.routes.ts), [`routes/catalog-lookups.routes.ts`](routes/catalog-lookups.routes.ts), [`routes/catalog-masters.routes.ts`](routes/catalog-masters.routes.ts), [`routes/catalog-media.routes.ts`](routes/catalog-media.routes.ts), [`routes/catalog-offerings.routes.ts`](routes/catalog-offerings.routes.ts) |
| Business workflows and authorization | [`services/catalog-access.service.ts`](services/catalog-access.service.ts), [`services/catalog-code.service.ts`](services/catalog-code.service.ts), [`services/catalog-course-plans.service.ts`](services/catalog-course-plans.service.ts), [`services/catalog-course-syllabus.service.ts`](services/catalog-course-syllabus.service.ts), [`services/catalog-courses.service.ts`](services/catalog-courses.service.ts), [`services/catalog-internship-plans.service.ts`](services/catalog-internship-plans.service.ts), [`services/catalog-internships.service.ts`](services/catalog-internships.service.ts), [`services/catalog-masters.service.ts`](services/catalog-masters.service.ts), [`services/catalog-media.service.ts`](services/catalog-media.service.ts), [`services/catalog-offerings.service.ts`](services/catalog-offerings.service.ts), [`services/catalog-persistence.service.ts`](services/catalog-persistence.service.ts), [`services/catalog-programs.service.ts`](services/catalog-programs.service.ts), [`services/catalog-assignment-access.service.ts`](services/catalog-assignment-access.service.ts), [`services/catalog-assignment-mutations.service.ts`](services/catalog-assignment-mutations.service.ts), [`services/catalog-assignment-queries.service.ts`](services/catalog-assignment-queries.service.ts), [`services/catalog-course-plan-queries.service.ts`](services/catalog-course-plan-queries.service.ts), [`services/catalog-course-queries.service.ts`](services/catalog-course-queries.service.ts), [`services/catalog-course-syllabus-queries.service.ts`](services/catalog-course-syllabus-queries.service.ts), [`services/catalog-master-queries.service.ts`](services/catalog-master-queries.service.ts), [`services/catalog-media-files.service.ts`](services/catalog-media-files.service.ts), [`services/catalog-media-owner-access.service.ts`](services/catalog-media-owner-access.service.ts), [`services/catalog-media-records.service.ts`](services/catalog-media-records.service.ts), [`services/catalog-offering-queries.service.ts`](services/catalog-offering-queries.service.ts), [`services/catalog-offering-records.service.ts`](services/catalog-offering-records.service.ts) |
| Reusable validation, projection or computation | [`utils/catalog-program-fields.util.ts`](utils/catalog-program-fields.util.ts), [`utils/catalog-test-fixture.util.ts`](utils/catalog-test-fixture.util.ts), [`utils/course-pricing.util.ts`](utils/course-pricing.util.ts), [`utils/course-test-fixture.util.ts`](utils/course-test-fixture.util.ts), [`utils/internship-financials.util.ts`](utils/internship-financials.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/catalog-access.service.ts`](services/catalog-access.service.ts), [`services/catalog-assignment-access.service.ts`](services/catalog-assignment-access.service.ts), [`services/catalog-media-owner-access.service.ts`](services/catalog-media-owner-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/catalog/:kind/:offeringId/assignments` | `catalog.view` | [`CatalogAssignmentsController.list`](controllers/catalog-assignments.controller.ts#L57) |
| GET | `/api/catalog/:kind/:offeringId/assignments/history` | `catalog.view`, `catalog.view_archived` | [`CatalogAssignmentsController.history`](controllers/catalog-assignments.controller.ts#L69) |
| GET | `/api/catalog/:kind/:offeringId/assignments/eligible` | `catalog.view`<br>`catalog.assign_trainers` or `catalog.assign_mentors` | [`CatalogAssignmentsController.eligible`](controllers/catalog-assignments.controller.ts#L81) |
| POST | `/api/catalog/:kind/:offeringId/assignments/:responsibility` | `catalog.assign_trainers` or `catalog.assign_mentors` | [`CatalogAssignmentsController.create`](controllers/catalog-assignments.controller.ts#L94) |
| PATCH | `/api/catalog/:kind/:offeringId/assignments/:responsibility/:assignmentId` | `catalog.assign_trainers` or `catalog.assign_mentors` | [`CatalogAssignmentsController.update`](controllers/catalog-assignments.controller.ts#L113) |
| PATCH | `/api/catalog/:kind/:offeringId/assignments/:responsibility/:assignmentId/status` | `catalog.assign_trainers` or `catalog.assign_mentors` | [`CatalogAssignmentsController.status`](controllers/catalog-assignments.controller.ts#L134) |
| PATCH | `/api/catalog/:kind/:offeringId/assignments/:responsibility/:assignmentId/primary` | `catalog.assign_trainers` or `catalog.assign_mentors` | [`CatalogAssignmentsController.primary`](controllers/catalog-assignments.controller.ts#L155) |
| DELETE | `/api/catalog/:kind/:offeringId/assignments/:responsibility/:assignmentId` | `catalog.archive`<br>`catalog.assign_trainers` or `catalog.assign_mentors` | [`CatalogAssignmentsController.archive`](controllers/catalog-assignments.controller.ts#L174) |
| POST | `/api/catalog/:kind/:offeringId/assignments/:responsibility/:assignmentId/restore` | `catalog.restore`<br>`catalog.assign_trainers` or `catalog.assign_mentors` | [`CatalogAssignmentsController.restore`](controllers/catalog-assignments.controller.ts#L195) |
| GET | `/api/catalog/offerings/:offeringId/media` | `catalog.view` | [`CatalogMediaController.list`](controllers/catalog-media.controller.ts#L50) |
| GET | `/api/catalog/offerings/:offeringId/plans/:planId/media` | `catalog.view` | [`CatalogMediaController.list`](controllers/catalog-media.controller.ts#L50) |
| GET | `/api/catalog/offerings/:offeringId/media/:id` | `catalog.view` | [`CatalogMediaController.detail`](controllers/catalog-media.controller.ts#L57) |
| GET | `/api/catalog/offerings/:offeringId/plans/:planId/media/:id` | `catalog.view` | [`CatalogMediaController.detail`](controllers/catalog-media.controller.ts#L57) |
| GET | `/api/catalog/offerings/:offeringId/media/:id/content` | `catalog.view` | [`CatalogMediaController.content`](controllers/catalog-media.controller.ts#L65) |
| GET | `/api/catalog/offerings/:offeringId/plans/:planId/media/:id/content` | `catalog.view` | [`CatalogMediaController.content`](controllers/catalog-media.controller.ts#L65) |
| POST | `/api/catalog/offerings/:offeringId/media` | `catalog.view`, `catalog.manage_media` | [`CatalogMediaController.upload`](controllers/catalog-media.controller.ts#L77) |
| POST | `/api/catalog/offerings/:offeringId/plans/:planId/media` | `catalog.view`, `catalog.manage_media` | [`CatalogMediaController.upload`](controllers/catalog-media.controller.ts#L77) |
| POST | `/api/catalog/offerings/:offeringId/media/:replacesId/replacement` | `catalog.view`, `catalog.manage_media` | [`CatalogMediaController.upload`](controllers/catalog-media.controller.ts#L77) |
| POST | `/api/catalog/offerings/:offeringId/plans/:planId/media/:replacesId/replacement` | `catalog.view`, `catalog.manage_media` | [`CatalogMediaController.upload`](controllers/catalog-media.controller.ts#L77) |
| POST | `/api/catalog/offerings/:offeringId/media/:id/rescan` | `catalog.view`, `catalog.manage_media` | [`CatalogMediaController.rescan`](controllers/catalog-media.controller.ts#L88) |
| POST | `/api/catalog/offerings/:offeringId/plans/:planId/media/:id/rescan` | `catalog.view`, `catalog.manage_media` | [`CatalogMediaController.rescan`](controllers/catalog-media.controller.ts#L88) |
| DELETE | `/api/catalog/offerings/:offeringId/media/:id` | `catalog.view`, `catalog.manage_media`, `catalog.archive` | [`CatalogMediaController.archive`](controllers/catalog-media.controller.ts#L97) |
| DELETE | `/api/catalog/offerings/:offeringId/plans/:planId/media/:id` | `catalog.view`, `catalog.manage_media`, `catalog.archive` | [`CatalogMediaController.archive`](controllers/catalog-media.controller.ts#L97) |
| POST | `/api/catalog/offerings/:offeringId/media/:id/restore` | `catalog.view`, `catalog.manage_media`, `catalog.restore` | [`CatalogMediaController.restore`](controllers/catalog-media.controller.ts#L104) |
| POST | `/api/catalog/offerings/:offeringId/plans/:planId/media/:id/restore` | `catalog.view`, `catalog.manage_media`, `catalog.restore` | [`CatalogMediaController.restore`](controllers/catalog-media.controller.ts#L104) |
| GET | `/api/catalog/internships` | `catalog.view` | [`CatalogInternshipsController.listInternships`](controllers/catalog-internships.controller.ts#L42) |
| GET | `/api/catalog/internships/archived` | `catalog.view`, `catalog.view_archived` | [`CatalogInternshipsController.listArchivedInternships`](controllers/catalog-internships.controller.ts#L51) |
| GET | `/api/catalog/internships/archived/:id` | `catalog.view`, `catalog.view_archived` | [`CatalogInternshipsController.getArchivedInternship`](controllers/catalog-internships.controller.ts#L60) |
| GET | `/api/catalog/internships/:id` | `catalog.view` | [`CatalogInternshipsController.getInternship`](controllers/catalog-internships.controller.ts#L69) |
| POST | `/api/catalog/internships` | `catalog.manage_internships` | [`CatalogInternshipsController.createInternship`](controllers/catalog-internships.controller.ts#L75) |
| PATCH | `/api/catalog/internships/:id` | `catalog.manage_internships` | [`CatalogInternshipsController.updateInternship`](controllers/catalog-internships.controller.ts#L84) |
| PATCH | `/api/catalog/internships/:id/status` | `catalog.manage_internships` | [`CatalogInternshipsController.changeInternshipStatus`](controllers/catalog-internships.controller.ts#L94) |
| PUT | `/api/catalog/internships/:id/technologies` | `catalog.manage_internships` | [`CatalogInternshipsController.replaceInternshipTechnologies`](controllers/catalog-internships.controller.ts#L109) |
| DELETE | `/api/catalog/internships/:id` | `catalog.manage_internships`, `catalog.archive` | [`CatalogInternshipsController.archiveInternship`](controllers/catalog-internships.controller.ts#L124) |
| POST | `/api/catalog/internships/:id/restore` | `catalog.manage_internships`, `catalog.restore` | [`CatalogInternshipsController.restoreInternship`](controllers/catalog-internships.controller.ts#L130) |
| GET | `/api/catalog/internships/:internshipId/plans` | `catalog.view` | [`CatalogInternshipPlansController.listInternshipPlans`](controllers/catalog-internship-plans.controller.ts#L37) |
| GET | `/api/catalog/internships/:internshipId/plans/archived` | `catalog.view`, `catalog.view_archived` | [`CatalogInternshipPlansController.listArchivedInternshipPlans`](controllers/catalog-internship-plans.controller.ts#L47) |
| GET | `/api/catalog/internships/:internshipId/plans/archived/:id` | `catalog.view`, `catalog.view_archived` | [`CatalogInternshipPlansController.getArchivedInternshipPlan`](controllers/catalog-internship-plans.controller.ts#L57) |
| GET | `/api/catalog/internships/:internshipId/plans/:id` | `catalog.view` | [`CatalogInternshipPlansController.getInternshipPlan`](controllers/catalog-internship-plans.controller.ts#L67) |
| POST | `/api/catalog/internships/:internshipId/plans` | `catalog.manage_internship_plans` | [`CatalogInternshipPlansController.createInternshipPlan`](controllers/catalog-internship-plans.controller.ts#L77) |
| PATCH | `/api/catalog/internships/:internshipId/plans/:id` | `catalog.manage_internship_plans` | [`CatalogInternshipPlansController.updateInternshipPlan`](controllers/catalog-internship-plans.controller.ts#L87) |
| PATCH | `/api/catalog/internships/:internshipId/plans/:id/status` | `catalog.manage_internship_plans` | [`CatalogInternshipPlansController.changeInternshipPlanStatus`](controllers/catalog-internship-plans.controller.ts#L98) |
| DELETE | `/api/catalog/internships/:internshipId/plans/:id` | `catalog.manage_internship_plans`, `catalog.archive` | [`CatalogInternshipPlansController.archiveInternshipPlan`](controllers/catalog-internship-plans.controller.ts#L115) |
| POST | `/api/catalog/internships/:internshipId/plans/:id/restore` | `catalog.manage_internship_plans`, `catalog.restore` | [`CatalogInternshipPlansController.restoreInternshipPlan`](controllers/catalog-internship-plans.controller.ts#L125) |
| GET | `/api/catalog/lookups/categories` | `catalog.select` | [`CatalogLookupsController.categories`](controllers/catalog-lookups.controller.ts#L38) |
| GET | `/api/catalog/lookups/technologies` | `catalog.select` | [`CatalogLookupsController.technologies`](controllers/catalog-lookups.controller.ts#L47) |
| GET | `/api/catalog/lookups/offerings` | `catalog.select` | [`CatalogLookupsController.development`](controllers/catalog-lookups.controller.ts#L56) |
| GET | `/api/catalog/lookups/departments` | `catalog.select` | [`CatalogLookupsController.departments`](controllers/catalog-lookups.controller.ts#L65) |
| GET | `/api/catalog/lookups/courses` | `catalog.select` | [`CatalogLookupsController.selectCourses`](controllers/catalog-lookups.controller.ts#L73) |
| GET | `/api/catalog/lookups/courses/:courseId/plans` | `catalog.select` | [`CatalogLookupsController.selectCoursePlans`](controllers/catalog-lookups.controller.ts#L82) |
| GET | `/api/catalog/lookups/internships` | `catalog.select` | [`CatalogLookupsController.internshipLookup`](controllers/catalog-lookups.controller.ts#L91) |
| GET | `/api/catalog/lookups/internships/:id/plans` | `catalog.select` | [`CatalogLookupsController.internshipPlanLookup`](controllers/catalog-lookups.controller.ts#L97) |
| GET | `/api/catalog/offerings` | `catalog.view` | [`CatalogOfferingsController.list`](controllers/catalog-offerings.controller.ts#L40) |
| GET | `/api/catalog/offerings/archived` | `catalog.view`, `catalog.view_archived` | [`CatalogOfferingsController.archived`](controllers/catalog-offerings.controller.ts#L47) |
| GET | `/api/catalog/offerings/archived/:id` | `catalog.view`, `catalog.view_archived` | [`CatalogOfferingsController.archivedDetail`](controllers/catalog-offerings.controller.ts#L57) |
| GET | `/api/catalog/offerings/:id` | `catalog.view` | [`CatalogOfferingsController.detail`](controllers/catalog-offerings.controller.ts#L64) |
| POST | `/api/catalog/offerings` | `catalog.manage_development` | [`CatalogOfferingsController.create`](controllers/catalog-offerings.controller.ts#L71) |
| PATCH | `/api/catalog/offerings/:id` | `catalog.manage_development` | [`CatalogOfferingsController.update`](controllers/catalog-offerings.controller.ts#L81) |
| PATCH | `/api/catalog/offerings/:id/status` | `catalog.manage_development` | [`CatalogOfferingsController.status`](controllers/catalog-offerings.controller.ts#L92) |
| PUT | `/api/catalog/offerings/:id/technologies` | `catalog.manage_development` | [`CatalogOfferingsController.mapTechnologies`](controllers/catalog-offerings.controller.ts#L103) |
| DELETE | `/api/catalog/offerings/:id` | `catalog.manage_development`, `catalog.archive` | [`CatalogOfferingsController.archive`](controllers/catalog-offerings.controller.ts#L116) |
| POST | `/api/catalog/offerings/:id/restore` | `catalog.manage_development`, `catalog.restore` | [`CatalogOfferingsController.restore`](controllers/catalog-offerings.controller.ts#L123) |
| GET | `/api/catalog/courses` | `catalog.view` | [`CatalogCoursesController.listCourses`](controllers/catalog-courses.controller.ts#L42) |
| GET | `/api/catalog/courses/archived` | `catalog.view`, `catalog.view_archived` | [`CatalogCoursesController.listArchivedCourses`](controllers/catalog-courses.controller.ts#L51) |
| GET | `/api/catalog/courses/archived/:id` | `catalog.view`, `catalog.view_archived` | [`CatalogCoursesController.getArchivedCourse`](controllers/catalog-courses.controller.ts#L60) |
| GET | `/api/catalog/courses/:id` | `catalog.view` | [`CatalogCoursesController.getCourse`](controllers/catalog-courses.controller.ts#L69) |
| POST | `/api/catalog/courses` | `catalog.manage_courses` | [`CatalogCoursesController.createCourse`](controllers/catalog-courses.controller.ts#L75) |
| PATCH | `/api/catalog/courses/:id` | `catalog.manage_courses` | [`CatalogCoursesController.updateCourse`](controllers/catalog-courses.controller.ts#L84) |
| PATCH | `/api/catalog/courses/:id/status` | `catalog.manage_courses` | [`CatalogCoursesController.changeCourseStatus`](controllers/catalog-courses.controller.ts#L94) |
| PUT | `/api/catalog/courses/:id/technologies` | `catalog.manage_courses` | [`CatalogCoursesController.replaceCourseTechnologies`](controllers/catalog-courses.controller.ts#L109) |
| DELETE | `/api/catalog/courses/:id` | `catalog.manage_courses`, `catalog.archive` | [`CatalogCoursesController.archiveCourse`](controllers/catalog-courses.controller.ts#L124) |
| POST | `/api/catalog/courses/:id/restore` | `catalog.manage_courses`, `catalog.restore` | [`CatalogCoursesController.restoreCourse`](controllers/catalog-courses.controller.ts#L130) |
| GET | `/api/catalog/courses/:courseId/plans` | `catalog.view` | [`CatalogCoursePlansController.listCoursePlans`](controllers/catalog-course-plans.controller.ts#L37) |
| GET | `/api/catalog/courses/:courseId/plans/archived` | `catalog.view`, `catalog.view_archived` | [`CatalogCoursePlansController.listArchivedCoursePlans`](controllers/catalog-course-plans.controller.ts#L47) |
| GET | `/api/catalog/courses/:courseId/plans/archived/:id` | `catalog.view`, `catalog.view_archived` | [`CatalogCoursePlansController.getArchivedCoursePlan`](controllers/catalog-course-plans.controller.ts#L57) |
| GET | `/api/catalog/courses/:courseId/plans/:id` | `catalog.view` | [`CatalogCoursePlansController.getCoursePlan`](controllers/catalog-course-plans.controller.ts#L67) |
| POST | `/api/catalog/courses/:courseId/plans` | `catalog.manage_course_plans` | [`CatalogCoursePlansController.createCoursePlan`](controllers/catalog-course-plans.controller.ts#L77) |
| PATCH | `/api/catalog/courses/:courseId/plans/:id` | `catalog.manage_course_plans` | [`CatalogCoursePlansController.updateCoursePlan`](controllers/catalog-course-plans.controller.ts#L87) |
| PATCH | `/api/catalog/courses/:courseId/plans/:id/status` | `catalog.manage_course_plans` | [`CatalogCoursePlansController.changeCoursePlanStatus`](controllers/catalog-course-plans.controller.ts#L98) |
| DELETE | `/api/catalog/courses/:courseId/plans/:id` | `catalog.manage_course_plans`, `catalog.archive` | [`CatalogCoursePlansController.archiveCoursePlan`](controllers/catalog-course-plans.controller.ts#L115) |
| POST | `/api/catalog/courses/:courseId/plans/:id/restore` | `catalog.manage_course_plans`, `catalog.restore` | [`CatalogCoursePlansController.restoreCoursePlan`](controllers/catalog-course-plans.controller.ts#L125) |
| GET | `/api/catalog/courses/:courseId/plans/:planId/syllabus/effective` | `catalog.view` | [`CatalogCourseSyllabusController.getEffectivePlanSyllabus`](controllers/catalog-course-syllabus.controller.ts#L51) |
| PATCH | `/api/catalog/courses/:courseId/plans/:planId/syllabus/override` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.changePlanSyllabusOverride`](controllers/catalog-course-syllabus.controller.ts#L61) |
| GET | `/api/catalog/courses/:courseId/syllabus/modules/archived` | `catalog.view`, `catalog.view_archived` | [`CatalogCourseSyllabusController.listArchivedSyllabus`](controllers/catalog-course-syllabus.controller.ts#L72) |
| GET | `/api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/archived` | `catalog.view`, `catalog.view_archived` | [`CatalogCourseSyllabusController.listArchivedSyllabus`](controllers/catalog-course-syllabus.controller.ts#L72) |
| GET | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/archived` | `catalog.view`, `catalog.view_archived` | [`CatalogCourseSyllabusController.listArchivedSyllabus`](controllers/catalog-course-syllabus.controller.ts#L72) |
| GET | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/archived` | `catalog.view`, `catalog.view_archived` | [`CatalogCourseSyllabusController.listArchivedSyllabus`](controllers/catalog-course-syllabus.controller.ts#L72) |
| GET | `/api/catalog/courses/:courseId/syllabus/modules` | `catalog.view` | [`CatalogCourseSyllabusController.listSyllabus`](controllers/catalog-course-syllabus.controller.ts#L82) |
| GET | `/api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics` | `catalog.view` | [`CatalogCourseSyllabusController.listSyllabus`](controllers/catalog-course-syllabus.controller.ts#L82) |
| GET | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules` | `catalog.view` | [`CatalogCourseSyllabusController.listSyllabus`](controllers/catalog-course-syllabus.controller.ts#L82) |
| GET | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics` | `catalog.view` | [`CatalogCourseSyllabusController.listSyllabus`](controllers/catalog-course-syllabus.controller.ts#L82) |
| GET | `/api/catalog/courses/:courseId/syllabus/modules/archived/:id` | `catalog.view`, `catalog.view_archived` | [`CatalogCourseSyllabusController.archivedDetail`](controllers/catalog-course-syllabus.controller.ts#L92) |
| GET | `/api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/archived/:id` | `catalog.view`, `catalog.view_archived` | [`CatalogCourseSyllabusController.archivedDetail`](controllers/catalog-course-syllabus.controller.ts#L92) |
| GET | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/archived/:id` | `catalog.view`, `catalog.view_archived` | [`CatalogCourseSyllabusController.archivedDetail`](controllers/catalog-course-syllabus.controller.ts#L92) |
| GET | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/archived/:id` | `catalog.view`, `catalog.view_archived` | [`CatalogCourseSyllabusController.archivedDetail`](controllers/catalog-course-syllabus.controller.ts#L92) |
| GET | `/api/catalog/courses/:courseId/syllabus/modules/:id` | `catalog.view` | [`CatalogCourseSyllabusController.detail`](controllers/catalog-course-syllabus.controller.ts#L103) |
| GET | `/api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/:id` | `catalog.view` | [`CatalogCourseSyllabusController.detail`](controllers/catalog-course-syllabus.controller.ts#L103) |
| GET | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:id` | `catalog.view` | [`CatalogCourseSyllabusController.detail`](controllers/catalog-course-syllabus.controller.ts#L103) |
| GET | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/:id` | `catalog.view` | [`CatalogCourseSyllabusController.detail`](controllers/catalog-course-syllabus.controller.ts#L103) |
| POST | `/api/catalog/courses/:courseId/syllabus/modules` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.createSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L114) |
| POST | `/api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.createSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L114) |
| POST | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.createSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L114) |
| POST | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.createSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L114) |
| PUT | `/api/catalog/courses/:courseId/syllabus/modules/order` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.reorderSyllabus`](controllers/catalog-course-syllabus.controller.ts#L124) |
| PUT | `/api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/order` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.reorderSyllabus`](controllers/catalog-course-syllabus.controller.ts#L124) |
| PUT | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/order` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.reorderSyllabus`](controllers/catalog-course-syllabus.controller.ts#L124) |
| PUT | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/order` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.reorderSyllabus`](controllers/catalog-course-syllabus.controller.ts#L124) |
| PATCH | `/api/catalog/courses/:courseId/syllabus/modules/:id` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.updateSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L134) |
| PATCH | `/api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/:id` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.updateSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L134) |
| PATCH | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:id` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.updateSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L134) |
| PATCH | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/:id` | `catalog.manage_course_syllabus` | [`CatalogCourseSyllabusController.updateSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L134) |
| DELETE | `/api/catalog/courses/:courseId/syllabus/modules/:id` | `catalog.manage_course_syllabus`, `catalog.archive` | [`CatalogCourseSyllabusController.archiveSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L145) |
| DELETE | `/api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/:id` | `catalog.manage_course_syllabus`, `catalog.archive` | [`CatalogCourseSyllabusController.archiveSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L145) |
| DELETE | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:id` | `catalog.manage_course_syllabus`, `catalog.archive` | [`CatalogCourseSyllabusController.archiveSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L145) |
| DELETE | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/:id` | `catalog.manage_course_syllabus`, `catalog.archive` | [`CatalogCourseSyllabusController.archiveSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L145) |
| POST | `/api/catalog/courses/:courseId/syllabus/modules/:id/restore` | `catalog.manage_course_syllabus`, `catalog.restore` | [`CatalogCourseSyllabusController.restoreSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L155) |
| POST | `/api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/:id/restore` | `catalog.manage_course_syllabus`, `catalog.restore` | [`CatalogCourseSyllabusController.restoreSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L155) |
| POST | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:id/restore` | `catalog.manage_course_syllabus`, `catalog.restore` | [`CatalogCourseSyllabusController.restoreSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L155) |
| POST | `/api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/:id/restore` | `catalog.manage_course_syllabus`, `catalog.restore` | [`CatalogCourseSyllabusController.restoreSyllabusItem`](controllers/catalog-course-syllabus.controller.ts#L155) |
| GET | `/api/catalog/:master` | `catalog.view` | [`CatalogMastersController.list`](controllers/catalog-masters.controller.ts#L52) |
| GET | `/api/catalog/:master/archived` | `catalog.view`, `catalog.view_archived` | [`CatalogMastersController.archived`](controllers/catalog-masters.controller.ts#L63) |
| GET | `/api/catalog/:master/archived/:id` | `catalog.view`, `catalog.view_archived` | [`CatalogMastersController.archivedDetail`](controllers/catalog-masters.controller.ts#L74) |
| GET | `/api/catalog/:master/:id` | `catalog.view` | [`CatalogMastersController.detail`](controllers/catalog-masters.controller.ts#L85) |
| POST | `/api/catalog/:master` | `catalog.manage_categories` or `catalog.manage_technologies` | [`CatalogMastersController.create`](controllers/catalog-masters.controller.ts#L96) |
| PATCH | `/api/catalog/:master/:id` | `catalog.manage_categories` or `catalog.manage_technologies` | [`CatalogMastersController.update`](controllers/catalog-masters.controller.ts#L107) |
| PATCH | `/api/catalog/:master/:id/status` | `catalog.manage_categories` or `catalog.manage_technologies` | [`CatalogMastersController.status`](controllers/catalog-masters.controller.ts#L119) |
| DELETE | `/api/catalog/:master/:id` | `catalog.archive`<br>`catalog.manage_categories` or `catalog.manage_technologies` | [`CatalogMastersController.archive`](controllers/catalog-masters.controller.ts#L131) |
| POST | `/api/catalog/:master/:id/restore` | `catalog.restore`<br>`catalog.manage_categories` or `catalog.manage_technologies` | [`CatalogMastersController.restore`](controllers/catalog-masters.controller.ts#L143) |

## Imports and exports

**CatalogModule** imports `AuthModule`, `TasksModule` and has no public providers.

## Transactions and locking

Preserve record ownership, effective dates, row locks and media staging, scanning and rollback. Validate per-definition selection and relationship scope.

## Tests

- Existing unit suites include [`catalog-offerings.spec.ts`](catalog-offerings.spec.ts), [`catalog.spec.ts`](catalog.spec.ts), [`course-plans-syllabus.spec.ts`](course-plans-syllabus.spec.ts), [`course-pricing.spec.ts`](course-pricing.spec.ts), [`courses.spec.ts`](courses.spec.ts).
- Relevant guarded suites include [`catalog-assignments.e2e-spec.ts`](../../../test/catalog-assignments.e2e-spec.ts), [`catalog-media.e2e-spec.ts`](../../../test/catalog-media.e2e-spec.ts), [`catalog-mysql-dependencies.e2e-spec.ts`](../../../test/catalog-mysql-dependencies.e2e-spec.ts), [`catalog-mysql.e2e-spec.ts`](../../../test/catalog-mysql.e2e-spec.ts), [`course-catalog-mysql.e2e-spec.ts`](../../../test/course-catalog-mysql.e2e-spec.ts), [`internship-catalog.e2e-spec.ts`](../../../test/internship-catalog.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
