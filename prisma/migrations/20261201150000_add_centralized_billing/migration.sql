-- DropForeignKey
ALTER TABLE `organization_document_numbers` DROP FOREIGN KEY `organization_document_numbers_document_type_fkey`;

-- AlterTable
ALTER TABLE `organization_document_numbering` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE') NOT NULL,
    ADD PRIMARY KEY (`document_type`);

-- AlterTable
ALTER TABLE `organization_document_numbers` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE') NOT NULL,
    ADD PRIMARY KEY (`document_type`, `issuance_key`);

-- AlterTable
ALTER TABLE `document_templates` MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE') NOT NULL;

-- AlterTable
ALTER TABLE `document_template_defaults` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE') NOT NULL,
    ADD PRIMARY KEY (`document_type`);

-- AlterTable
ALTER TABLE `commercial_documents` MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE') NOT NULL;

-- CreateTable
CREATE TABLE `billing_mutex` (
    `id` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_agreements` (
    `id` VARCHAR(30) NOT NULL,
    `source` ENUM('QUOTATION', 'DEAL', 'PROJECT', 'ENROLLMENT', 'CHANGE_ORDER', 'DIRECT') NOT NULL,
    `origin_key` VARCHAR(100) NOT NULL,
    `source_hash` CHAR(64) NOT NULL,
    `snapshot` JSON NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `creator_id` VARCHAR(30) NOT NULL,
    `acceptance_id` VARCHAR(30) NULL,
    `deal_id` VARCHAR(30) NULL,
    `project_id` VARCHAR(30) NULL,
    `enrollment_id` VARCHAR(30) NULL,
    `change_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `billing_agreements_origin_key_key`(`origin_key`),
    UNIQUE INDEX `billing_agreements_acceptance_id_key`(`acceptance_id`),
    UNIQUE INDEX `billing_agreements_deal_id_key`(`deal_id`),
    UNIQUE INDEX `billing_agreements_project_id_key`(`project_id`),
    UNIQUE INDEX `billing_agreements_enrollment_id_key`(`enrollment_id`),
    UNIQUE INDEX `billing_agreements_change_id_key`(`change_id`),
    INDEX `billing_agreements_client_id_created_at_idx`(`client_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_agreement_lines` (
    `id` VARCHAR(30) NOT NULL,
    `agreement_id` VARCHAR(30) NOT NULL,
    `line_key` VARCHAR(40) NOT NULL,
    `total` DECIMAL(16, 2) NOT NULL,
    `reserved` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `billed` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `reduction` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `snapshot` JSON NOT NULL,

    UNIQUE INDEX `billing_agreement_lines_agreement_id_line_key_key`(`agreement_id`, `line_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_invoices` (
    `id` VARCHAR(30) NOT NULL,
    `operation_key` CHAR(64) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `creator_id` VARCHAR(30) NOT NULL,
    `kind` ENUM('INVOICE', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'CREDIT_NOTE', 'DEBIT_NOTE') NOT NULL,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'ISSUED', 'REJECTED', 'WITHDRAWN', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `method` ENUM('FULL', 'ADVANCE', 'MILESTONE', 'HOURLY', 'RECURRING', 'INSTALLMENT', 'FINAL', 'CHANGE_ORDER', 'DIRECT') NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `financial` JSON NOT NULL,
    `financial_hash` CHAR(64) NOT NULL,
    `approved_hash` CHAR(64) NULL,
    `number` VARCHAR(64) NULL,
    `original_id` VARCHAR(30) NULL,
    `issued_at` DATETIME(3) NULL,
    `due_on` DATE NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `integration_status` VARCHAR(24) NOT NULL DEFAULT 'NOT_EVALUATED',
    `irn` CHAR(64) NULL,
    `acknowledgement` JSON NULL,

    UNIQUE INDEX `billing_invoices_operation_key_key`(`operation_key`),
    UNIQUE INDEX `billing_invoices_number_key`(`number`),
    UNIQUE INDEX `billing_invoices_irn_key`(`irn`),
    INDEX `billing_invoices_client_id_status_created_at_idx`(`client_id`, `status`, `created_at`),
    INDEX `billing_invoices_status_kind_issued_at_idx`(`status`, `kind`, `issued_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_claims` (
    `id` VARCHAR(30) NOT NULL,
    `invoice_id` VARCHAR(30) NOT NULL,
    `line_id` VARCHAR(30) NOT NULL,
    `total` DECIMAL(16, 2) NOT NULL,
    `snapshot` JSON NOT NULL,

    UNIQUE INDEX `billing_claims_invoice_id_line_id_key`(`invoice_id`, `line_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_reviews` (
    `id` VARCHAR(30) NOT NULL,
    `invoice_id` VARCHAR(30) NOT NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `financial_hash` CHAR(64) NOT NULL,
    `approved` BOOLEAN NOT NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `billing_reviews_invoice_id_financial_hash_created_at_idx`(`invoice_id`, `financial_hash`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_schedules` (
    `id` VARCHAR(30) NOT NULL,
    `agreement_id` VARCHAR(30) NOT NULL,
    `creator_id` VARCHAR(30) NOT NULL,
    `method` ENUM('FULL', 'ADVANCE', 'MILESTONE', 'HOURLY', 'RECURRING', 'INSTALLMENT', 'FINAL', 'CHANGE_ORDER', 'DIRECT') NOT NULL,
    `kind` ENUM('INVOICE', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'CREDIT_NOTE', 'DEBIT_NOTE') NOT NULL,
    `configuration` JSON NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    `next_on` DATE NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `billing_schedules_status_next_on_idx`(`status`, `next_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_occurrences` (
    `id` VARCHAR(30) NOT NULL,
    `schedule_id` VARCHAR(30) NOT NULL,
    `due_on` DATE NOT NULL,
    `invoice_id` VARCHAR(30) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `last_attempt_at` DATETIME(3) NULL,
    `last_failure` VARCHAR(100) NULL,

    UNIQUE INDEX `billing_occurrences_invoice_id_key`(`invoice_id`),
    UNIQUE INDEX `billing_occurrences_schedule_id_due_on_key`(`schedule_id`, `due_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_pdfs` (
    `invoice_id` VARCHAR(30) NOT NULL,
    `state` VARCHAR(16) NOT NULL,
    `layout` JSON NOT NULL,
    `lease` CHAR(64) NULL,
    `lease_until` DATETIME(3) NULL,
    `bytes` LONGBLOB NULL,
    `sha256` CHAR(64) NULL,

    PRIMARY KEY (`invoice_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_shares` (
    `id` VARCHAR(30) NOT NULL,
    `invoice_id` VARCHAR(30) NOT NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `channel` VARCHAR(16) NOT NULL,
    `recipient` VARCHAR(191) NULL,
    `status` VARCHAR(20) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,

    UNIQUE INDEX `billing_shares_token_hash_key`(`token_hash`),
    INDEX `billing_shares_invoice_id_created_at_idx`(`invoice_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_work_approvals` (
    `id` VARCHAR(30) NOT NULL,
    `work_log_id` VARCHAR(30) NOT NULL,
    `line_id` VARCHAR(30) NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `classification` VARCHAR(16) NOT NULL,
    `seconds` INTEGER NOT NULL,
    `snapshot` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `billing_work_approvals_work_log_id_key`(`work_log_id`),
    INDEX `billing_work_approvals_line_id_created_at_idx`(`line_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_work_uses` (
    `invoice_id` VARCHAR(30) NOT NULL,
    `approval_id` VARCHAR(30) NOT NULL,
    `seconds` INTEGER NOT NULL,
    `snapshot` JSON NOT NULL,

    PRIMARY KEY (`invoice_id`, `approval_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

