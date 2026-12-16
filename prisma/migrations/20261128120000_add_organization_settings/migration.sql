-- CreateTable
CREATE TABLE `organization_profile` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `version` INTEGER NOT NULL DEFAULT 0,
    `display_name` VARCHAR(160) NULL,
    `legal_name` VARCHAR(180) NULL,
    `website` VARCHAR(255) NULL,
    `gstin` VARCHAR(15) NULL,
    `pan_secret` TEXT NULL,
    `supplier_state` CHAR(2) NULL,
    `registration_type` VARCHAR(50) NULL,
    `registration_number` VARCHAR(80) NULL,
    `authorized_contact` VARCHAR(120) NULL,
    `authorized_role` VARCHAR(100) NULL,
    `logo_id` VARCHAR(30) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `organization_profile_logo_id_key`(`logo_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_addresses` (
    `kind` VARCHAR(12) NOT NULL,
    `profile_id` INTEGER NOT NULL DEFAULT 1,
    `line1` VARCHAR(180) NOT NULL,
    `line2` VARCHAR(180) NULL,
    `city` VARCHAR(100) NOT NULL,
    `region` VARCHAR(100) NOT NULL,
    `postal_code` VARCHAR(20) NULL,
    `country` CHAR(2) NOT NULL,

    PRIMARY KEY (`kind`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_contacts` (
    `id` VARCHAR(30) NOT NULL,
    `profile_id` INTEGER NOT NULL DEFAULT 1,
    `purpose` VARCHAR(16) NOT NULL,
    `channel` VARCHAR(12) NOT NULL,
    `value` VARCHAR(191) NOT NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `organization_contacts_purpose_channel_value_key`(`purpose`, `channel`, `value`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_general_settings` (
    `profile_id` INTEGER NOT NULL DEFAULT 1,
    `version` INTEGER NOT NULL DEFAULT 0,
    `timezone` VARCHAR(80) NOT NULL DEFAULT 'Asia/Kolkata',
    `locale` VARCHAR(20) NOT NULL DEFAULT 'en-IN',
    `date_format` VARCHAR(12) NOT NULL DEFAULT 'DD/MM/YYYY',
    `time_format` VARCHAR(12) NOT NULL DEFAULT '12_HOUR',
    `contact_preference` VARCHAR(12) NULL,
    `office_start` CHAR(5) NULL,
    `office_end` CHAR(5) NULL,

    PRIMARY KEY (`profile_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_financial_settings` (
    `profile_id` INTEGER NOT NULL DEFAULT 1,
    `version` INTEGER NOT NULL DEFAULT 0,
    `currency` CHAR(3) NOT NULL DEFAULT 'INR',
    `fiscal_month` INTEGER NOT NULL DEFAULT 4,
    `fiscal_day` INTEGER NOT NULL DEFAULT 1,
    `default_bank_id` VARCHAR(30) NULL,
    `default_terms_id` VARCHAR(30) NULL,
    `advance_mode` VARCHAR(12) NOT NULL DEFAULT 'NONE',
    `advance_value` DECIMAL(16, 2) NULL,

    PRIMARY KEY (`profile_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_bank_accounts` (
    `id` VARCHAR(30) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `holder` VARCHAR(120) NOT NULL,
    `bank` VARCHAR(120) NOT NULL,
    `branch` VARCHAR(120) NOT NULL,
    `ifsc` VARCHAR(11) NOT NULL,
    `account_secret` TEXT NOT NULL,
    `account_last_four` CHAR(4) NOT NULL,
    `upi_secret` TEXT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',

    INDEX `organization_bank_accounts_status_id_idx`(`status`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_payment_methods` (
    `id` VARCHAR(30) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `kind` VARCHAR(16) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',

    UNIQUE INDEX `organization_payment_methods_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_payment_terms` (
    `id` VARCHAR(30) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `due_days` INTEGER NOT NULL,
    `description` VARCHAR(255) NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',

    UNIQUE INDEX `organization_payment_terms_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_tax_codes` (
    `id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `classification` VARCHAR(16) NOT NULL,

    UNIQUE INDEX `organization_tax_codes_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_tax_versions` (
    `id` VARCHAR(30) NOT NULL,
    `tax_code_id` VARCHAR(30) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `effective_from` DATE NOT NULL,
    `effective_to` DATE NULL,
    `cgst` DECIMAL(7, 4) NOT NULL,
    `sgst` DECIMAL(7, 4) NOT NULL,
    `igst` DECIMAL(7, 4) NOT NULL,
    `reference` VARCHAR(240) NOT NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'DRAFT',

    INDEX `organization_tax_versions_tax_code_id_status_effective_from_idx`(`tax_code_id`, `status`, `effective_from`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_brand_assets` (
    `id` VARCHAR(30) NOT NULL,
    `profile_id` INTEGER NOT NULL DEFAULT 1,
    `media_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `organization_brand_assets_media_id_key`(`media_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `organization_profile` ADD CONSTRAINT `organization_profile_logo_id_fkey` FOREIGN KEY (`logo_id`) REFERENCES `organization_brand_assets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_addresses` ADD CONSTRAINT `organization_addresses_profile_id_fkey` FOREIGN KEY (`profile_id`) REFERENCES `organization_profile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_contacts` ADD CONSTRAINT `organization_contacts_profile_id_fkey` FOREIGN KEY (`profile_id`) REFERENCES `organization_profile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_general_settings` ADD CONSTRAINT `organization_general_settings_profile_id_fkey` FOREIGN KEY (`profile_id`) REFERENCES `organization_profile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_financial_settings` ADD CONSTRAINT `organization_financial_settings_profile_id_fkey` FOREIGN KEY (`profile_id`) REFERENCES `organization_profile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_financial_settings` ADD CONSTRAINT `organization_financial_settings_default_bank_id_fkey` FOREIGN KEY (`default_bank_id`) REFERENCES `organization_bank_accounts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_financial_settings` ADD CONSTRAINT `organization_financial_settings_default_terms_id_fkey` FOREIGN KEY (`default_terms_id`) REFERENCES `organization_payment_terms`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_tax_versions` ADD CONSTRAINT `organization_tax_versions_tax_code_id_fkey` FOREIGN KEY (`tax_code_id`) REFERENCES `organization_tax_codes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_brand_assets` ADD CONSTRAINT `organization_brand_assets_profile_id_fkey` FOREIGN KEY (`profile_id`) REFERENCES `organization_profile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_brand_assets` ADD CONSTRAINT `organization_brand_assets_media_id_fkey` FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE organization_profile ADD CONSTRAINT organization_singleton CHECK (id = 1);
ALTER TABLE organization_tax_versions ADD CONSTRAINT organization_tax_interval CHECK (effective_to IS NULL OR effective_to > effective_from);
