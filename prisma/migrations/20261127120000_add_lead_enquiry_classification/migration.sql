ALTER TABLE `leads`
  ADD COLUMN `service_category_id` VARCHAR(30) NULL,
  ADD COLUMN `service_offering_id` VARCHAR(30) NULL,
  ADD COLUMN `offering_plan_id` VARCHAR(30) NULL,
  ADD COLUMN `enquiry_scope` VARCHAR(40) GENERATED ALWAYS AS (
    CASE
      WHEN `deleted_at` IS NOT NULL THEN NULL
      WHEN `service_category_id` IS NULL THEN 'UNCLASSIFIED'
      WHEN `status` IN ('UNQUALIFIED', 'CONVERTED', 'LOST') THEN NULL
      WHEN `service_offering_id` IS NOT NULL THEN CONCAT('O:', `service_offering_id`)
      ELSE CONCAT('C:', `service_category_id`)
    END
  ) VIRTUAL,
  ADD CONSTRAINT `chk_leads_offering_has_category`
    CHECK (`service_offering_id` IS NULL OR `service_category_id` IS NOT NULL),
  ADD CONSTRAINT `chk_leads_plan_has_offering`
    CHECK (`offering_plan_id` IS NULL OR `service_offering_id` IS NOT NULL),
  ADD UNIQUE INDEX `uq_lead_phone_enquiry_scope` (`normalized_phone`, `enquiry_scope`),
  ADD INDEX `leads_service_category_id_idx` (`service_category_id`),
  ADD INDEX `leads_service_offering_id_service_category_id_idx` (`service_offering_id`, `service_category_id`),
  ADD INDEX `leads_offering_plan_id_service_offering_id_idx` (`offering_plan_id`, `service_offering_id`),
  ADD CONSTRAINT `leads_service_category_id_fkey` FOREIGN KEY (`service_category_id`)
    REFERENCES `service_categories` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `leads_service_offering_id_service_category_id_fkey`
    FOREIGN KEY (`service_offering_id`, `service_category_id`)
    REFERENCES `service_offerings` (`id`, `category_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `leads_offering_plan_id_service_offering_id_fkey`
    FOREIGN KEY (`offering_plan_id`, `service_offering_id`)
    REFERENCES `offering_plans` (`id`, `offering_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
