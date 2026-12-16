-- Common Deal record. Existing CRM tables and rows are preserved.
CREATE TABLE `deals` (
    `id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `description` TEXT NULL,
    `requirements` TEXT NULL,
    `agreed_scope` TEXT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `source_lead_id` VARCHAR(30) NULL,
    `service_category_id` VARCHAR(30) NOT NULL,
    `service_offering_id` VARCHAR(30) NOT NULL,
    `offering_plan_id` VARCHAR(30) NULL,
    `department_id` VARCHAR(30) NOT NULL,
    `assigned_to_id` VARCHAR(30) NULL,
    `expected_start` DATE NULL,
    `expected_end` DATE NULL,
    `pricing_kind` ENUM('FIXED', 'HOURLY', 'CUSTOM_QUOTE', 'COURSE', 'FREE', 'FEE_BASED', 'STIPEND_BASED') NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `base_amount` DECIMAL(16, 2) NOT NULL,
    `hourly_rate` DECIMAL(16, 2) NULL,
    `estimated_hours` DECIMAL(9, 2) NULL,
    `registration_fee` DECIMAL(16, 2) NOT NULL,
    `discount_type` ENUM('FIXED', 'PERCENT') NULL,
    `discount_value` DECIMAL(18, 4) NULL,
    `discount_amount` DECIMAL(16, 2) NOT NULL,
    `tax_treatment` ENUM('NONE', 'EXCLUSIVE', 'INCLUSIVE') NOT NULL,
    `tax_rate` DECIMAL(7, 4) NULL,
    `tax_amount` DECIMAL(16, 2) NOT NULL,
    `customer_payable` DECIMAL(16, 2) NOT NULL,
    `stipend_amount` DECIMAL(16, 2) NULL,
    `stipend_frequency` ENUM('WEEKLY', 'MONTHLY', 'ONE_TIME') NULL,
    `catalog_snapshot` JSON NOT NULL,
    `confirmation_snapshot` JSON NULL,
    `status` ENUM('DRAFT', 'CONFIRMED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `cancellation_reason` VARCHAR(500) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `confirmed_by_id` VARCHAR(30) NULL,
    `completed_at` DATETIME(3) NULL,
    `completed_by_id` VARCHAR(30) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `cancelled_by_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_at` DATETIME(3) NULL,
    `deleted_by_id` VARCHAR(30) NULL,
    `restored_at` DATETIME(3) NULL,
    `restored_by_id` VARCHAR(30) NULL,

    UNIQUE INDEX `deals_code_key`(`code`),
    UNIQUE INDEX `deals_source_lead_id_key`(`source_lead_id`),
    INDEX `deals_client_id_deleted_at_status_idx`(`client_id`, `deleted_at`, `status`),
    INDEX `deals_department_id_deleted_at_status_idx`(`department_id`, `deleted_at`, `status`),
    INDEX `deals_assigned_to_id_deleted_at_status_idx`(`assigned_to_id`, `deleted_at`, `status`),
    INDEX `deals_created_by_id_deleted_at_idx`(`created_by_id`, `deleted_at`),
    INDEX `deals_deleted_at_status_created_at_idx`(`deleted_at`, `status`, `created_at`),
    INDEX `deals_service_offering_id_service_category_id_idx`(`service_offering_id`, `service_category_id`),
    INDEX `deals_offering_plan_id_service_offering_id_idx`(`offering_plan_id`, `service_offering_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_source_lead_id_fkey` FOREIGN KEY (`source_lead_id`) REFERENCES `leads`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_service_category_id_fkey` FOREIGN KEY (`service_category_id`) REFERENCES `service_categories`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_service_offering_id_service_category_id_fkey` FOREIGN KEY (`service_offering_id`, `service_category_id`) REFERENCES `service_offerings`(`id`, `category_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_offering_plan_id_service_offering_id_fkey` FOREIGN KEY (`offering_plan_id`, `service_offering_id`) REFERENCES `offering_plans`(`id`, `offering_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_assigned_to_id_fkey` FOREIGN KEY (`assigned_to_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_confirmed_by_id_fkey` FOREIGN KEY (`confirmed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_completed_by_id_fkey` FOREIGN KEY (`completed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_cancelled_by_id_fkey` FOREIGN KEY (`cancelled_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `deals` ADD CONSTRAINT `deals_restored_by_id_fkey` FOREIGN KEY (`restored_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `deals`
  ADD CONSTRAINT `chk_deals_plan_kind` CHECK ((`pricing_kind` IN ('FIXED', 'HOURLY', 'CUSTOM_QUOTE')) = (`offering_plan_id` IS NULL)),
  ADD CONSTRAINT `chk_deals_nonnegative_amounts` CHECK (`base_amount` >= 0 AND `registration_fee` >= 0 AND `discount_amount` >= 0 AND `tax_amount` >= 0 AND `customer_payable` >= 0),
  ADD CONSTRAINT `chk_deals_hourly_terms` CHECK ((`pricing_kind` = 'HOURLY' AND `hourly_rate` IS NOT NULL AND `hourly_rate` >= 0 AND `estimated_hours` IS NOT NULL AND `estimated_hours` > 0) OR (`pricing_kind` <> 'HOURLY' AND `hourly_rate` IS NULL AND `estimated_hours` IS NULL)),
  ADD CONSTRAINT `chk_deals_no_customer_charge` CHECK (`pricing_kind` NOT IN ('FREE', 'STIPEND_BASED') OR (`base_amount` = 0 AND `registration_fee` = 0 AND `discount_amount` = 0 AND `tax_amount` = 0 AND `customer_payable` = 0)),
  ADD CONSTRAINT `chk_deals_stipend_terms` CHECK ((`pricing_kind` = 'STIPEND_BASED' AND `stipend_amount` IS NOT NULL AND `stipend_amount` > 0 AND `stipend_frequency` IS NOT NULL) OR (`pricing_kind` <> 'STIPEND_BASED' AND `stipend_amount` IS NULL AND `stipend_frequency` IS NULL)),
  ADD CONSTRAINT `chk_deals_date_order` CHECK (`expected_start` IS NULL OR `expected_end` IS NULL OR `expected_start` <= `expected_end`),
  ADD CONSTRAINT `chk_deals_archive_terminal` CHECK (`deleted_at` IS NULL OR `status` IN ('COMPLETED', 'CANCELLED')),
  ADD CONSTRAINT `chk_deals_confirmation_required` CHECK (`status` NOT IN ('CONFIRMED', 'COMPLETED') OR (`confirmed_at` IS NOT NULL AND `confirmation_snapshot` IS NOT NULL)),
  ADD CONSTRAINT `chk_deals_cancel_reason` CHECK (`status` <> 'CANCELLED' OR (`cancelled_at` IS NOT NULL AND `cancellation_reason` IS NOT NULL AND CHAR_LENGTH(TRIM(`cancellation_reason`)) > 0));
