-- CreateTable
CREATE TABLE `organization_document_numbering` (
    `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE') NOT NULL,
    `profile_id` INTEGER NOT NULL DEFAULT 1,
    `prefix` VARCHAR(12) NOT NULL,
    `separator` CHAR(1) NOT NULL,
    `padding` INTEGER NOT NULL,
    `year_format` ENUM('NONE', 'SHORT_RANGE', 'FULL_RANGE', 'START_YEAR') NOT NULL,
    `reset_policy` ENUM('NEVER', 'FINANCIAL_YEAR') NOT NULL,
    `fiscal_month` INTEGER NULL,
    `fiscal_day` INTEGER NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `organization_document_numbering_prefix_key`(`prefix`),
    PRIMARY KEY (`document_type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_document_preferences` (
    `kind` ENUM('QUOTATION', 'INVOICE') NOT NULL,
    `profile_id` INTEGER NOT NULL DEFAULT 1,
    `validity_days` INTEGER NULL,
    `payment_terms_id` VARCHAR(30) NULL,
    `bank_account_id` VARCHAR(30) NULL,
    `terms` TEXT NULL,
    `footer` TEXT NULL,
    `advance_mode` ENUM('INHERIT', 'NONE', 'FIXED', 'PERCENT') NULL,
    `advance_value` DECIMAL(16, 2) NULL,
    `show_branding` BOOLEAN NOT NULL DEFAULT true,
    `tax_display` ENUM('SUMMARY', 'ITEMIZED') NULL,
    `signatory` VARCHAR(120) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`kind`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_document_numbers` (
    `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE') NOT NULL,
    `issuance_key` VARCHAR(64) NOT NULL,
    `number` VARCHAR(64) NOT NULL,
    `prefix` VARCHAR(12) NOT NULL,
    `counter_key` VARCHAR(12) NOT NULL,
    `sequence` INTEGER NOT NULL,
    `policy_version` INTEGER NOT NULL,
    `issued_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `organization_document_numbers_number_key`(`number`),
    INDEX `organization_document_numbers_prefix_document_type_idx`(`prefix`, `document_type`),
    UNIQUE INDEX `organization_document_numbers_counter_key_sequence_key`(`counter_key`, `sequence`),
    PRIMARY KEY (`document_type`, `issuance_key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `organization_document_numbering` ADD CONSTRAINT `organization_document_numbering_profile_id_fkey` FOREIGN KEY (`profile_id`) REFERENCES `organization_profile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_document_preferences` ADD CONSTRAINT `organization_document_preferences_profile_id_fkey` FOREIGN KEY (`profile_id`) REFERENCES `organization_profile`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_document_preferences` ADD CONSTRAINT `organization_document_preferences_payment_terms_id_fkey` FOREIGN KEY (`payment_terms_id`) REFERENCES `organization_payment_terms`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_document_preferences` ADD CONSTRAINT `organization_document_preferences_bank_account_id_fkey` FOREIGN KEY (`bank_account_id`) REFERENCES `organization_bank_accounts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_document_numbers` ADD CONSTRAINT `organization_document_numbers_document_type_fkey` FOREIGN KEY (`document_type`) REFERENCES `organization_document_numbering`(`document_type`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enforce invariants for future issuance and document-specific preference rows.
ALTER TABLE organization_document_numbering ADD CONSTRAINT doc_numbering_padding CHECK (padding BETWEEN 1 AND 10),
    ADD CONSTRAINT doc_numbering_year_reset CHECK (reset_policy <> 'FINANCIAL_YEAR' OR year_format <> 'NONE'),
    ADD CONSTRAINT doc_numbering_fiscal_basis CHECK ((fiscal_month IS NULL AND fiscal_day IS NULL) OR
        (fiscal_month IS NOT NULL AND fiscal_day IS NOT NULL AND fiscal_month BETWEEN 1 AND 12 AND fiscal_day BETWEEN 1 AND 31));

ALTER TABLE organization_document_preferences ADD CONSTRAINT doc_prefs_validity CHECK (
    (kind = 'QUOTATION' AND validity_days IS NOT NULL AND validity_days BETWEEN 1 AND 365 AND advance_mode IS NOT NULL AND tax_display IS NULL) OR
    (kind = 'INVOICE' AND validity_days IS NULL AND advance_mode IS NULL AND tax_display IS NOT NULL)),
    ADD CONSTRAINT doc_prefs_advance CHECK (
        ((advance_mode IS NULL OR advance_mode IN ('INHERIT','NONE')) AND advance_value IS NULL) OR
        (advance_mode = 'FIXED' AND advance_value IS NOT NULL AND advance_value > 0) OR
        (advance_mode = 'PERCENT' AND advance_value IS NOT NULL AND advance_value > 0 AND advance_value <= 100));

ALTER TABLE organization_document_numbers ADD CONSTRAINT doc_number_sequence CHECK (sequence > 0 AND policy_version > 0);
