-- CreateTable
CREATE TABLE `business_code_sequences` (
    `prefix` VARCHAR(12) NOT NULL,
    `last_number` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`prefix`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `service_categories` (
    `id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `description` TEXT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `display_order` INTEGER NOT NULL DEFAULT 0,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `service_categories_code_key`(`code`),
    INDEX `service_categories_deleted_at_status_display_order_idx`(`deleted_at`, `status`, `display_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `technology_categories` (
    `id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `description` TEXT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `display_order` INTEGER NOT NULL DEFAULT 0,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `technology_categories_code_key`(`code`),
    INDEX `technology_categories_deleted_at_status_display_order_idx`(`deleted_at`, `status`, `display_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `service_offerings` (
    `id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `type` ENUM('DEVELOPMENT', 'COURSE', 'INTERNSHIP') NOT NULL,
    `category_id` VARCHAR(30) NOT NULL,
    `department_id` VARCHAR(30) NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `short_description` VARCHAR(500) NULL,
    `description` TEXT NULL,
    `certificate_available` BOOLEAN NOT NULL DEFAULT false,
    `pricing_model` ENUM('FIXED', 'HOURLY', 'CUSTOM_QUOTE') NULL,
    `starting_price` DECIMAL(14, 2) NULL,
    `maximum_estimated_price` DECIMAL(14, 2) NULL,
    `price_currency` CHAR(3) NULL,
    `estimated_duration_value` INTEGER NULL,
    `estimated_duration_unit` ENUM('DAY', 'WEEK', 'MONTH') NULL,
    `status` ENUM('DRAFT', 'ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'DRAFT',
    `display_order` INTEGER NOT NULL DEFAULT 0,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `service_offerings_code_key`(`code`),
    INDEX `idx_offerings_lookup`(`type`, `status`, `deleted_at`, `display_order`),
    INDEX `idx_offerings_category`(`category_id`, `status`, `deleted_at`),
    INDEX `idx_offerings_department`(`department_id`, `deleted_at`),
    UNIQUE INDEX `uq_offerings_id_category`(`id`, `category_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `offering_technologies` (
    `offering_id` VARCHAR(30) NOT NULL,
    `technology_id` VARCHAR(30) NOT NULL,
    `removed_at` DATETIME(3) NULL,

    INDEX `offering_technologies_technology_id_offering_id_idx`(`technology_id`, `offering_id`),
    PRIMARY KEY (`offering_id`, `technology_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `service_categories` ADD CONSTRAINT `service_categories_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_categories` ADD CONSTRAINT `service_categories_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_categories` ADD CONSTRAINT `service_categories_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technology_categories` ADD CONSTRAINT `technology_categories_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technology_categories` ADD CONSTRAINT `technology_categories_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technology_categories` ADD CONSTRAINT `technology_categories_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_offerings` ADD CONSTRAINT `service_offerings_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `service_categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_offerings` ADD CONSTRAINT `service_offerings_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_offerings` ADD CONSTRAINT `service_offerings_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_offerings` ADD CONSTRAINT `service_offerings_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_offerings` ADD CONSTRAINT `service_offerings_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `offering_technologies` ADD CONSTRAINT `offering_technologies_offering_id_fkey` FOREIGN KEY (`offering_id`) REFERENCES `service_offerings`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `offering_technologies` ADD CONSTRAINT `offering_technologies_technology_id_fkey` FOREIGN KEY (`technology_id`) REFERENCES `technology_categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
