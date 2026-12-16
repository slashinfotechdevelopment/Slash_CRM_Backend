-- CreateTable
CREATE TABLE `offering_employees` (
    `id` VARCHAR(30) NOT NULL,
    `offering_id` VARCHAR(30) NOT NULL,
    `employee_id` VARCHAR(30) NOT NULL,
    `responsibility` ENUM('TRAINER', 'MENTOR') NOT NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `description` VARCHAR(500) NULL,
    `start_date` DATE NULL,
    `end_date` DATE NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `current_slot` INTEGER GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL THEN 1 ELSE NULL END) VIRTUAL,
    `primary_slot` VARCHAR(16) GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL AND `is_primary` = TRUE THEN `responsibility` ELSE NULL END) VIRTUAL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `uq_offering_employee_current`(`offering_id`, `employee_id`, `responsibility`, `current_slot`),
    UNIQUE INDEX `uq_offering_employee_primary`(`offering_id`, `primary_slot`),
    INDEX `idx_offering_employee_list`(`offering_id`, `responsibility`, `deleted_at`, `status`),
    INDEX `idx_offering_employee_employee`(`employee_id`, `deleted_at`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `offering_employees` ADD CONSTRAINT `offering_employees_offering_id_fkey` FOREIGN KEY (`offering_id`) REFERENCES `service_offerings`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `offering_employees` ADD CONSTRAINT `offering_employees_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `offering_employees` ADD CONSTRAINT `offering_employees_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `offering_employees` ADD CONSTRAINT `offering_employees_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `offering_employees` ADD CONSTRAINT `offering_employees_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
