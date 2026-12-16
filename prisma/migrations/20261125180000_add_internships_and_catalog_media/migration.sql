-- AlterTable
ALTER TABLE `offering_plans` ADD COLUMN `financial_type` ENUM('FREE', 'FEE_BASED', 'STIPEND_BASED') NULL,
    ADD COLUMN `stipend_amount` DECIMAL(14, 2) NULL,
    ADD COLUMN `stipend_frequency` ENUM('WEEKLY', 'MONTHLY', 'ONE_TIME') NULL;

-- CreateTable
CREATE TABLE `internship_details` (
    `offering_id` VARCHAR(30) NOT NULL,
    `mode` ENUM('ONLINE', 'OFFLINE', 'HYBRID') NOT NULL,
    `objectives` TEXT NULL,
    `learning_outcomes` TEXT NULL,
    `eligibility` TEXT NULL,
    `qualifications` TEXT NULL,
    `prerequisites` TEXT NULL,
    `required_skills` TEXT NULL,
    `target_audience` TEXT NULL,
    `responsibilities` TEXT NULL,
    `demo_description` TEXT NULL,
    `demo_video_url` VARCHAR(500) NULL,
    `orientation` TEXT NULL,

    PRIMARY KEY (`offering_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `catalog_media_attachments` (
    `id` VARCHAR(30) NOT NULL,
    `media_id` VARCHAR(30) NOT NULL,
    `offering_id` VARCHAR(30) NOT NULL,
    `plan_id` VARCHAR(30) NULL,
    `plan_slot` VARCHAR(30) GENERATED ALWAYS AS (COALESCE(`plan_id`, '')) VIRTUAL,
    `purpose` ENUM('BANNER', 'BROCHURE', 'SAMPLE_CERTIFICATE', 'SERVICE_IMAGE', 'SUPPORTING_DOCUMENT') NOT NULL,
    `singleton_slot` VARCHAR(24) GENERATED ALWAYS AS (CASE WHEN `is_current` = TRUE AND `deleted_at` IS NULL AND `purpose` IN ('BANNER','BROCHURE','SAMPLE_CERTIFICATE') THEN `purpose` ELSE NULL END) VIRTUAL,
    `replaces_id` VARCHAR(30) NULL,
    `is_current` BOOLEAN NOT NULL DEFAULT false,
    `display_order` INTEGER NOT NULL DEFAULT 0,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `catalog_media_attachments_media_id_key`(`media_id`),
    INDEX `idx_catalog_media_owner`(`offering_id`, `plan_id`, `deleted_at`, `display_order`),
    INDEX `catalog_media_attachments_plan_id_offering_id_idx`(`plan_id`, `offering_id`),
    UNIQUE INDEX `uq_catalog_media_current_slot`(`offering_id`, `plan_slot`, `singleton_slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `internship_details` ADD CONSTRAINT `internship_details_offering_id_fkey` FOREIGN KEY (`offering_id`) REFERENCES `service_offerings`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `catalog_media_attachments` ADD CONSTRAINT `catalog_media_attachments_offering_id_fkey` FOREIGN KEY (`offering_id`) REFERENCES `service_offerings`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `catalog_media_attachments` ADD CONSTRAINT `catalog_media_attachments_plan_id_offering_id_fkey` FOREIGN KEY (`plan_id`, `offering_id`) REFERENCES `offering_plans`(`id`, `offering_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `catalog_media_attachments` ADD CONSTRAINT `catalog_media_attachments_media_id_fkey` FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `catalog_media_attachments` ADD CONSTRAINT `catalog_media_attachments_replaces_id_fkey` FOREIGN KEY (`replaces_id`) REFERENCES `catalog_media_attachments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `catalog_media_attachments` ADD CONSTRAINT `catalog_media_attachments_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `catalog_media_attachments` ADD CONSTRAINT `catalog_media_attachments_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `catalog_media_attachments` ADD CONSTRAINT `catalog_media_attachments_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
