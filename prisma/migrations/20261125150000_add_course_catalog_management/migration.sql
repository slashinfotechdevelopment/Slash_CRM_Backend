-- CreateTable
CREATE TABLE `course_details` (
    `offering_id` VARCHAR(30) NOT NULL,
    `objectives` TEXT NULL,
    `learning_outcomes` TEXT NULL,
    `eligibility` TEXT NULL,
    `prerequisites` TEXT NULL,
    `target_audience` TEXT NULL,
    `demo_available` BOOLEAN NOT NULL DEFAULT false,
    `demo_video_url` VARCHAR(500) NULL,
    `demo_class_information` TEXT NULL,
    `course_mode` ENUM('ONLINE', 'OFFLINE', 'HYBRID') NOT NULL,

    PRIMARY KEY (`offering_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `offering_plans` (
    `id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `offering_id` VARCHAR(30) NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `description` TEXT NULL,
    `duration_value` INTEGER NOT NULL,
    `duration_unit` ENUM('DAY', 'WEEK', 'MONTH') NOT NULL,
    `mode` ENUM('ONLINE', 'OFFLINE', 'HYBRID') NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `fee` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `registration_fee` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `discount_type` ENUM('FIXED', 'PERCENT') NULL,
    `discount_value` DECIMAL(14, 4) NULL,
    `tax_treatment` ENUM('NONE', 'EXCLUSIVE', 'INCLUSIVE') NOT NULL DEFAULT 'NONE',
    `tax_rate` DECIMAL(7, 4) NULL,
    `certificate_available` BOOLEAN NULL,
    `syllabus_override` BOOLEAN NOT NULL DEFAULT false,
    `start_date` DATE NULL,
    `end_date` DATE NULL,
    `capacity` INTEGER NULL,
    `status` ENUM('DRAFT', 'ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'DRAFT',
    `display_order` INTEGER NOT NULL DEFAULT 0,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `offering_plans_code_key`(`code`),
    INDEX `idx_plans_lookup`(`offering_id`, `status`, `deleted_at`, `display_order`),
    UNIQUE INDEX `uq_offering_plans_id_offering`(`id`, `offering_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `course_syllabus_modules` (
    `id` VARCHAR(30) NOT NULL,
    `course_id` VARCHAR(30) NOT NULL,
    `plan_id` VARCHAR(30) NULL,
    `plan_slot` VARCHAR(30) GENERATED ALWAYS AS (COALESCE(`plan_id`, '')) VIRTUAL,
    `title` VARCHAR(180) NOT NULL,
    `description` TEXT NULL,
    `position` INTEGER NOT NULL,
    `active_position` INTEGER GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL THEN `position` ELSE NULL END) VIRTUAL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `course_syllabus_modules_plan_id_course_id_idx`(`plan_id`, `course_id`),
    INDEX `course_syllabus_modules_course_id_deleted_at_idx`(`course_id`, `deleted_at`),
    UNIQUE INDEX `uq_syllabus_module_position`(`course_id`, `plan_slot`, `active_position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `course_syllabus_topics` (
    `id` VARCHAR(30) NOT NULL,
    `module_id` VARCHAR(30) NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `description` TEXT NULL,
    `position` INTEGER NOT NULL,
    `active_position` INTEGER GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL THEN `position` ELSE NULL END) VIRTUAL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `course_syllabus_topics_module_id_deleted_at_idx`(`module_id`, `deleted_at`),
    UNIQUE INDEX `course_syllabus_topics_module_id_active_position_key`(`module_id`, `active_position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `course_details` ADD CONSTRAINT `course_details_offering_id_fkey` FOREIGN KEY (`offering_id`) REFERENCES `service_offerings`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `offering_plans` ADD CONSTRAINT `offering_plans_offering_id_fkey` FOREIGN KEY (`offering_id`) REFERENCES `service_offerings`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `offering_plans` ADD CONSTRAINT `offering_plans_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `offering_plans` ADD CONSTRAINT `offering_plans_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `offering_plans` ADD CONSTRAINT `offering_plans_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_syllabus_modules` ADD CONSTRAINT `course_syllabus_modules_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_syllabus_modules` ADD CONSTRAINT `course_syllabus_modules_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_syllabus_modules` ADD CONSTRAINT `course_syllabus_modules_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_syllabus_modules` ADD CONSTRAINT `course_syllabus_modules_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `course_details`(`offering_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_syllabus_modules` ADD CONSTRAINT `course_syllabus_modules_plan_id_course_id_fkey` FOREIGN KEY (`plan_id`, `course_id`) REFERENCES `offering_plans`(`id`, `offering_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `course_syllabus_topics` ADD CONSTRAINT `course_syllabus_topics_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_syllabus_topics` ADD CONSTRAINT `course_syllabus_topics_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_syllabus_topics` ADD CONSTRAINT `course_syllabus_topics_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_syllabus_topics` ADD CONSTRAINT `course_syllabus_topics_module_id_fkey` FOREIGN KEY (`module_id`) REFERENCES `course_syllabus_modules`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
