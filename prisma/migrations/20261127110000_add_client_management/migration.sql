-- CreateTable
CREATE TABLE `clients` (
    `id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(30) NOT NULL,
    `type` ENUM('INDIVIDUAL', 'COMPANY') NOT NULL,
    `display_name` VARCHAR(180) NOT NULL,
    `individual_name` VARCHAR(180) NULL,
    `legal_name` VARCHAR(180) NULL,
    `primary_contact_name` VARCHAR(150) NULL,
    `email` VARCHAR(191) NULL,
    `phone` VARCHAR(25) NULL,
    `alternate_email` VARCHAR(191) NULL,
    `alternate_phone` VARCHAR(25) NULL,
    `website` VARCHAR(191) NULL,
    `gstin` VARCHAR(15) NULL,
    `department_id` VARCHAR(30) NOT NULL,
    `client_profile_id` VARCHAR(30) NULL,
    `source` VARCHAR(180) NULL,
    `notes` TEXT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,

    UNIQUE INDEX `clients_code_key`(`code`),
    UNIQUE INDEX `clients_gstin_key`(`gstin`),
    UNIQUE INDEX `clients_client_profile_id_key`(`client_profile_id`),
    INDEX `clients_department_id_deleted_at_status_idx`(`department_id`, `deleted_at`, `status`),
    INDEX `clients_deleted_at_status_display_name_idx`(`deleted_at`, `status`, `display_name`),
    INDEX `clients_email_idx`(`email`),
    INDEX `clients_phone_idx`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `client_contacts` (
    `id` VARCHAR(30) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `designation` VARCHAR(120) NULL,
    `phone` VARCHAR(25) NULL,
    `email` VARCHAR(191) NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `primary_slot` INTEGER GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL AND `is_primary` THEN 1 ELSE NULL END) VIRTUAL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,

    INDEX `client_contacts_client_id_deleted_at_status_idx`(`client_id`, `deleted_at`, `status`),
    UNIQUE INDEX `uq_client_contact_primary`(`client_id`, `primary_slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `client_addresses` (
    `id` VARCHAR(30) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `label` VARCHAR(100) NOT NULL,
    `line_1` VARCHAR(255) NOT NULL,
    `line_2` VARCHAR(255) NULL,
    `city` VARCHAR(100) NOT NULL,
    `state` VARCHAR(100) NULL,
    `postal_code` VARCHAR(20) NULL,
    `country` VARCHAR(100) NOT NULL,
    `billing` BOOLEAN NOT NULL DEFAULT false,
    `shipping` BOOLEAN NOT NULL DEFAULT false,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `default_billing` BOOLEAN NOT NULL DEFAULT false,
    `default_shipping` BOOLEAN NOT NULL DEFAULT false,
    `primary_slot` INTEGER GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL AND `is_primary` THEN 1 ELSE NULL END) VIRTUAL,
    `billing_slot` INTEGER GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL AND `default_billing` THEN 1 ELSE NULL END) VIRTUAL,
    `shipping_slot` INTEGER GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL AND `default_shipping` THEN 1 ELSE NULL END) VIRTUAL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,

    INDEX `client_addresses_client_id_deleted_at_status_idx`(`client_id`, `deleted_at`, `status`),
    UNIQUE INDEX `uq_client_address_primary`(`client_id`, `primary_slot`),
    UNIQUE INDEX `uq_client_address_billing`(`client_id`, `billing_slot`),
    UNIQUE INDEX `uq_client_address_shipping`(`client_id`, `shipping_slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `client_assignments` (
    `id` VARCHAR(30) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `employee_id` VARCHAR(30) NOT NULL,
    `is_manager` BOOLEAN NOT NULL DEFAULT false,
    `employee_slot` INTEGER GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL AND TRUE THEN 1 ELSE NULL END) VIRTUAL,
    `manager_slot` INTEGER GENERATED ALWAYS AS (CASE WHEN `deleted_at` IS NULL AND `is_manager` THEN 1 ELSE NULL END) VIRTUAL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NULL,
    `deleted_by_id` VARCHAR(30) NULL,

    INDEX `client_assignments_employee_id_deleted_at_status_idx`(`employee_id`, `deleted_at`, `status`),
    INDEX `client_assignments_client_id_deleted_at_status_idx`(`client_id`, `deleted_at`, `status`),
    UNIQUE INDEX `uq_client_assignment_current`(`client_id`, `employee_id`, `employee_slot`),
    UNIQUE INDEX `uq_client_assignment_manager`(`client_id`, `manager_slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `clients` ADD CONSTRAINT `clients_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clients` ADD CONSTRAINT `clients_client_profile_id_fkey` FOREIGN KEY (`client_profile_id`) REFERENCES `client_profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clients` ADD CONSTRAINT `clients_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clients` ADD CONSTRAINT `clients_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clients` ADD CONSTRAINT `clients_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_contacts` ADD CONSTRAINT `client_contacts_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_contacts` ADD CONSTRAINT `client_contacts_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_contacts` ADD CONSTRAINT `client_contacts_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_contacts` ADD CONSTRAINT `client_contacts_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_addresses` ADD CONSTRAINT `client_addresses_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_addresses` ADD CONSTRAINT `client_addresses_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_addresses` ADD CONSTRAINT `client_addresses_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_addresses` ADD CONSTRAINT `client_addresses_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_assignments` ADD CONSTRAINT `client_assignments_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_assignments` ADD CONSTRAINT `client_assignments_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_assignments` ADD CONSTRAINT `client_assignments_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_assignments` ADD CONSTRAINT `client_assignments_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_assignments` ADD CONSTRAINT `client_assignments_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
