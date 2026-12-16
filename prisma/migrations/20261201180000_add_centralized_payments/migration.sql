-- DropForeignKey
ALTER TABLE `organization_document_numbers` DROP FOREIGN KEY `organization_document_numbers_document_type_fkey`;

-- AlterTable
ALTER TABLE `commercial_documents` MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER') NOT NULL;

-- AlterTable
ALTER TABLE `document_template_defaults` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER') NOT NULL,
    ADD PRIMARY KEY (`document_type`);

-- AlterTable
ALTER TABLE `document_templates` MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER') NOT NULL;

-- AlterTable
ALTER TABLE `organization_document_numbering` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER') NOT NULL,
    ADD PRIMARY KEY (`document_type`);

-- AlterTable
ALTER TABLE `organization_document_numbers` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER') NOT NULL,
    ADD PRIMARY KEY (`document_type`, `issuance_key`);

-- CreateTable
CREATE TABLE `payment_mutex` (
    `id` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_policy` (
    `id` INTEGER NOT NULL,
    `version` INTEGER NOT NULL,
    `configuration` JSON NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `financial_periods` (
    `id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(16) NOT NULL,
    `fiscal_year` INTEGER NOT NULL,
    `period_month` INTEGER NOT NULL,
    `starts_on` DATE NOT NULL,
    `ends_on` DATE NOT NULL,
    `timezone` VARCHAR(80) NOT NULL DEFAULT 'Asia/Kolkata',
    `status` ENUM('OPEN', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `closed_at` DATETIME(3) NULL,
    `closed_by_id` VARCHAR(30) NULL,
    `reopened_at` DATETIME(3) NULL,
    `reopened_by_id` VARCHAR(30) NULL,
    `reason` VARCHAR(500) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `financial_periods_code_key`(`code`),
    INDEX `financial_periods_starts_on_ends_on_status_idx`(`starts_on`, `ends_on`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_records` (
    `id` VARCHAR(30) NOT NULL,
    `operation_key` CHAR(64) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `creator_id` VARCHAR(30) NOT NULL,
    `kind` ENUM('INVOICE_PAYMENT', 'ADVANCE_RECEIPT') NOT NULL,
    `status` ENUM('DRAFT', 'PENDING_VERIFICATION', 'PENDING_APPROVAL', 'APPROVED', 'PENDING_CLEARANCE', 'CONFIRMED', 'BOUNCED', 'REJECTED', 'FAILED', 'REVERSED') NOT NULL DEFAULT 'DRAFT',
    `currency` CHAR(3) NOT NULL DEFAULT 'INR',
    `amount` DECIMAL(16, 2) NOT NULL,
    `allocated_amount` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `unallocated_amount` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `refunded_amount` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `reversed_amount` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `disputed_amount` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `effective_date` DATE NOT NULL,
    `recorded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `verified_at` DATETIME(3) NULL,
    `verified_by_id` VARCHAR(30) NULL,
    `approved_at` DATETIME(3) NULL,
    `approved_hash` CHAR(64) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `confirmed_by_id` VARCHAR(30) NULL,
    `cleared_at` DATETIME(3) NULL,
    `payment_method_id` VARCHAR(30) NOT NULL,
    `method_kind` VARCHAR(16) NOT NULL,
    `bank_account_id` VARCHAR(30) NULL,
    `agreement_id` VARCHAR(30) NULL,
    `advance_request_id` VARCHAR(30) NULL,
    `reference_normalized` VARCHAR(120) NULL,
    `reference_unique_key` VARCHAR(180) NULL,
    `payer_details` JSON NOT NULL,
    `evidence_media_id` VARCHAR(30) NULL,
    `notes` VARCHAR(2000) NULL,
    `gst_advance_snapshot` JSON NULL,
    `snapshot` JSON NOT NULL,
    `snapshot_hash` CHAR(64) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `reverses_payment_id` VARCHAR(30) NULL,
    `is_simulated` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `payment_records_operation_key_key`(`operation_key`),
    UNIQUE INDEX `payment_records_reference_unique_key_key`(`reference_unique_key`),
    INDEX `payment_records_client_id_status_effective_date_idx`(`client_id`, `status`, `effective_date`),
    INDEX `payment_records_agreement_id_status_idx`(`agreement_id`, `status`),
    INDEX `payment_records_status_effective_date_idx`(`status`, `effective_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_reviews` (
    `id` VARCHAR(30) NOT NULL,
    `payment_id` VARCHAR(30) NOT NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `snapshot_hash` CHAR(64) NOT NULL,
    `approved` BOOLEAN NOT NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `payment_reviews_payment_id_snapshot_hash_created_at_idx`(`payment_id`, `snapshot_hash`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_allocations` (
    `id` VARCHAR(30) NOT NULL,
    `operation_key` CHAR(64) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `payment_id` VARCHAR(30) NOT NULL,
    `invoice_id` VARCHAR(30) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `event_type` ENUM('ALLOCATE', 'RELEASE', 'ADVANCE_APPLY', 'ADVANCE_UNAPPLY') NOT NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `effective_date` DATE NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `actor_id` VARCHAR(30) NOT NULL,
    `reason` VARCHAR(500) NULL,
    `related_refund_id` VARCHAR(30) NULL,
    `related_reversal_id` VARCHAR(30) NULL,
    `gst_adjustment_snapshot` JSON NULL,
    `snapshot_hash` CHAR(64) NOT NULL,

    UNIQUE INDEX `payment_allocations_operation_key_key`(`operation_key`),
    INDEX `payment_allocations_invoice_id_effective_date_idx`(`invoice_id`, `effective_date`),
    INDEX `payment_allocations_payment_id_invoice_id_created_at_idx`(`payment_id`, `invoice_id`, `created_at`),
    INDEX `payment_allocations_client_id_effective_date_idx`(`client_id`, `effective_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_receipts` (
    `id` VARCHAR(30) NOT NULL,
    `kind` ENUM('PAYMENT_RECEIPT', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER') NOT NULL,
    `payment_id` VARCHAR(30) NULL,
    `refund_id` VARCHAR(30) NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `number` VARCHAR(64) NOT NULL,
    `issued_at` DATETIME(3) NOT NULL,
    `snapshot` JSON NOT NULL,
    `snapshot_hash` CHAR(64) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `payment_receipts_number_key`(`number`),
    INDEX `payment_receipts_client_id_issued_at_idx`(`client_id`, `issued_at`),
    UNIQUE INDEX `payment_receipts_payment_id_kind_key`(`payment_id`, `kind`),
    UNIQUE INDEX `payment_receipts_refund_id_kind_key`(`refund_id`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `receipt_pdfs` (
    `receipt_id` VARCHAR(30) NOT NULL,
    `state` VARCHAR(16) NOT NULL,
    `layout` JSON NOT NULL,
    `lease` CHAR(64) NULL,
    `lease_until` DATETIME(3) NULL,
    `bytes` LONGBLOB NULL,
    `sha256` CHAR(64) NULL,

    PRIMARY KEY (`receipt_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `receipt_shares` (
    `id` VARCHAR(30) NOT NULL,
    `receipt_id` VARCHAR(30) NOT NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `channel` VARCHAR(16) NOT NULL,
    `recipient` VARCHAR(191) NULL,
    `status` VARCHAR(20) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,

    UNIQUE INDEX `receipt_shares_token_hash_key`(`token_hash`),
    INDEX `receipt_shares_receipt_id_created_at_idx`(`receipt_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_refunds` (
    `id` VARCHAR(30) NOT NULL,
    `operation_key` CHAR(64) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `payment_id` VARCHAR(30) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `creator_id` VARCHAR(30) NOT NULL,
    `approved_by_id` VARCHAR(30) NULL,
    `confirmed_by_id` VARCHAR(30) NULL,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'DISBURSED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING_APPROVAL',
    `amount` DECIMAL(16, 2) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `method_kind` VARCHAR(16) NOT NULL,
    `bank_account_id` VARCHAR(30) NULL,
    `transaction_ref` VARCHAR(120) NULL,
    `effective_date` DATE NULL,
    `approved_at` DATETIME(3) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `approved_hash` CHAR(64) NULL,
    `snapshot` JSON NOT NULL,
    `snapshot_hash` CHAR(64) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `payment_refunds_operation_key_key`(`operation_key`),
    INDEX `payment_refunds_payment_id_status_idx`(`payment_id`, `status`),
    INDEX `payment_refunds_client_id_status_created_at_idx`(`client_id`, `status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_reversals` (
    `id` VARCHAR(30) NOT NULL,
    `operation_key` CHAR(64) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `payment_id` VARCHAR(30) NOT NULL,
    `kind` ENUM('REVERSAL', 'CHEQUE_BOUNCE') NOT NULL,
    `status` ENUM('PENDING_APPROVAL', 'APPROVED', 'CONFIRMED', 'REJECTED') NOT NULL DEFAULT 'PENDING_APPROVAL',
    `creator_id` VARCHAR(30) NOT NULL,
    `approved_by_id` VARCHAR(30) NULL,
    `confirmed_by_id` VARCHAR(30) NULL,
    `reason` VARCHAR(500) NOT NULL,
    `effective_date` DATE NULL,
    `approved_at` DATETIME(3) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `snapshot_hash` CHAR(64) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `payment_reversals_operation_key_key`(`operation_key`),
    INDEX `payment_reversals_payment_id_status_idx`(`payment_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_disputes` (
    `id` VARCHAR(30) NOT NULL,
    `payment_id` VARCHAR(30) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `status` ENUM('OPEN', 'WON', 'LOST') NOT NULL DEFAULT 'OPEN',
    `reason` VARCHAR(500) NOT NULL,
    `reference` VARCHAR(120) NOT NULL,
    `opened_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `resolved_at` DATETIME(3) NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `notes` VARCHAR(2000) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `payment_disputes_payment_id_status_idx`(`payment_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_gateway_intents` (
    `id` VARCHAR(30) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `invoice_id` VARCHAR(30) NOT NULL,
    `share_id` VARCHAR(30) NULL,
    `provider` VARCHAR(32) NOT NULL,
    `mode` ENUM('DISABLED', 'SIMULATED') NOT NULL DEFAULT 'SIMULATED',
    `status` ENUM('CREATED', 'PENDING', 'SUCCEEDED_SIMULATED', 'FAILED_SIMULATED', 'CANCELLED_SIMULATED', 'EXPIRED') NOT NULL DEFAULT 'CREATED',
    `amount` DECIMAL(16, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'INR',
    `idempotency_key` CHAR(64) NOT NULL,
    `provider_order_ref` VARCHAR(120) NOT NULL,
    `settlement_ref` VARCHAR(120) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `payment_gateway_intents_idempotency_key_key`(`idempotency_key`),
    UNIQUE INDEX `payment_gateway_intents_provider_order_ref_key`(`provider_order_ref`),
    INDEX `payment_gateway_intents_invoice_id_status_idx`(`invoice_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_gateway_attempts` (
    `id` VARCHAR(30) NOT NULL,
    `intent_id` VARCHAR(30) NOT NULL,
    `attempt_number` INTEGER NOT NULL,
    `status` ENUM('CREATED', 'PENDING', 'SUCCEEDED_SIMULATED', 'FAILED_SIMULATED', 'CANCELLED_SIMULATED', 'EXPIRED') NOT NULL,
    `provider_payment_ref` VARCHAR(120) NOT NULL,
    `failure_reason` VARCHAR(500) NULL,
    `is_simulated` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `payment_gateway_attempts_intent_id_attempt_number_key`(`intent_id`, `attempt_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_gateway_events` (
    `id` VARCHAR(30) NOT NULL,
    `intent_id` VARCHAR(30) NOT NULL,
    `provider` VARCHAR(32) NOT NULL,
    `event_type` VARCHAR(64) NOT NULL,
    `provider_event_id` VARCHAR(120) NOT NULL,
    `payload` JSON NOT NULL,
    `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `processed_at` DATETIME(3) NULL,
    `is_simulated` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `payment_gateway_events_provider_event_id_key`(`provider_event_id`),
    INDEX `payment_gateway_events_intent_id_received_at_idx`(`intent_id`, `received_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bank_statement_imports` (
    `id` VARCHAR(30) NOT NULL,
    `bank_account_id` VARCHAR(30) NOT NULL,
    `filename` VARCHAR(255) NOT NULL,
    `file_sha256` CHAR(64) NOT NULL,
    `format` VARCHAR(10) NOT NULL,
    `row_count` INTEGER NOT NULL,
    `mapping` JSON NOT NULL,
    `imported_by_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `bank_statement_imports_bank_account_id_file_sha256_key`(`bank_account_id`, `file_sha256`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bank_statement_lines` (
    `id` VARCHAR(30) NOT NULL,
    `import_id` VARCHAR(30) NOT NULL,
    `bank_account_id` VARCHAR(30) NOT NULL,
    `row_index` INTEGER NOT NULL,
    `tx_date` DATE NOT NULL,
    `direction` ENUM('CREDIT', 'DEBIT') NOT NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `reference` VARCHAR(180) NULL,
    `description` VARCHAR(500) NOT NULL,
    `status` ENUM('UNMATCHED', 'PARTIAL', 'RECONCILED') NOT NULL DEFAULT 'UNMATCHED',
    `matched_amount` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `fingerprint` CHAR(64) NOT NULL,

    UNIQUE INDEX `bank_statement_lines_fingerprint_key`(`fingerprint`),
    INDEX `bank_statement_lines_bank_account_id_tx_date_status_idx`(`bank_account_id`, `tx_date`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bank_reconciliation_matches` (
    `id` VARCHAR(30) NOT NULL,
    `statement_line_id` VARCHAR(30) NOT NULL,
    `target_kind` ENUM('CUSTOMER_PAYMENT', 'PAYMENT_REFUND', 'STIPEND_DISBURSEMENT', 'GATEWAY_CHARGE', 'BANK_SETTLEMENT') NOT NULL,
    `payment_id` VARCHAR(30) NULL,
    `refund_id` VARCHAR(30) NULL,
    `stipend_disbursement_id` VARCHAR(30) NULL,
    `matched_amount` DECIMAL(16, 2) NOT NULL,
    `gross_amount` DECIMAL(16, 2) NULL,
    `fee_amount` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `actor_id` VARCHAR(30) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'CONFIRMED',
    `unmatch_reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `bank_reconciliation_matches_statement_line_id_status_idx`(`statement_line_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stipend_disbursements` (
    `id` VARCHAR(30) NOT NULL,
    `operation_key` CHAR(64) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `stipend_id` VARCHAR(30) NOT NULL,
    `enrollment_id` VARCHAR(30) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `status` ENUM('PENDING_APPROVAL', 'APPROVED', 'DISBURSED', 'REJECTED', 'REVERSED') NOT NULL DEFAULT 'PENDING_APPROVAL',
    `method_kind` VARCHAR(16) NOT NULL,
    `bank_account_id` VARCHAR(30) NULL,
    `transaction_ref` VARCHAR(120) NULL,
    `effective_date` DATE NULL,
    `creator_id` VARCHAR(30) NOT NULL,
    `approved_by_id` VARCHAR(30) NULL,
    `confirmed_by_id` VARCHAR(30) NULL,
    `reversed_by_id` VARCHAR(30) NULL,
    `reason` VARCHAR(500) NOT NULL,
    `approved_at` DATETIME(3) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `reversed_at` DATETIME(3) NULL,
    `snapshot_hash` CHAR(64) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `stipend_disbursements_operation_key_key`(`operation_key`),
    INDEX `stipend_disbursements_stipend_id_status_idx`(`stipend_id`, `status`),
    INDEX `stipend_disbursements_enrollment_id_status_idx`(`enrollment_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_reminders` (
    `id` VARCHAR(30) NOT NULL,
    `invoice_id` VARCHAR(30) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `channel` VARCHAR(16) NOT NULL,
    `recipient` VARCHAR(191) NOT NULL,
    `subject` VARCHAR(200) NOT NULL,
    `message` VARCHAR(2000) NOT NULL,
    `status` VARCHAR(24) NOT NULL,
    `sent_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `payment_reminders_invoice_id_created_at_idx`(`invoice_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `operational_payment_overrides` (
    `id` VARCHAR(30) NOT NULL,
    `entity_type` VARCHAR(32) NOT NULL,
    `entity_id` VARCHAR(30) NOT NULL,
    `agreement_id` VARCHAR(30) NULL,
    `required_amount` DECIMAL(16, 2) NOT NULL,
    `paid_amount` DECIMAL(16, 2) NOT NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `operational_payment_overrides_entity_type_entity_id_idx`(`entity_type`, `entity_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `organization_document_numbers` ADD CONSTRAINT `organization_document_numbers_document_type_fkey` FOREIGN KEY (`document_type`) REFERENCES `organization_document_numbering`(`document_type`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `financial_periods` ADD CONSTRAINT `financial_periods_closed_by_id_fkey` FOREIGN KEY (`closed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `financial_periods` ADD CONSTRAINT `financial_periods_reopened_by_id_fkey` FOREIGN KEY (`reopened_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_creator_id_fkey` FOREIGN KEY (`creator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_verified_by_id_fkey` FOREIGN KEY (`verified_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_confirmed_by_id_fkey` FOREIGN KEY (`confirmed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_payment_method_id_fkey` FOREIGN KEY (`payment_method_id`) REFERENCES `organization_payment_methods`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_bank_account_id_fkey` FOREIGN KEY (`bank_account_id`) REFERENCES `organization_bank_accounts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_agreement_id_fkey` FOREIGN KEY (`agreement_id`) REFERENCES `billing_agreements`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_advance_request_id_fkey` FOREIGN KEY (`advance_request_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_evidence_media_id_fkey` FOREIGN KEY (`evidence_media_id`) REFERENCES `media`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_reverses_payment_id_fkey` FOREIGN KEY (`reverses_payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_reviews` ADD CONSTRAINT `payment_reviews_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_reviews` ADD CONSTRAINT `payment_reviews_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_allocations` ADD CONSTRAINT `payment_allocations_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_allocations` ADD CONSTRAINT `payment_allocations_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_allocations` ADD CONSTRAINT `payment_allocations_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_allocations` ADD CONSTRAINT `payment_allocations_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_receipts` ADD CONSTRAINT `payment_receipts_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_receipts` ADD CONSTRAINT `payment_receipts_refund_id_fkey` FOREIGN KEY (`refund_id`) REFERENCES `payment_refunds`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_receipts` ADD CONSTRAINT `payment_receipts_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `receipt_pdfs` ADD CONSTRAINT `receipt_pdfs_receipt_id_fkey` FOREIGN KEY (`receipt_id`) REFERENCES `payment_receipts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `receipt_shares` ADD CONSTRAINT `receipt_shares_receipt_id_fkey` FOREIGN KEY (`receipt_id`) REFERENCES `payment_receipts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `receipt_shares` ADD CONSTRAINT `receipt_shares_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_refunds` ADD CONSTRAINT `payment_refunds_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_refunds` ADD CONSTRAINT `payment_refunds_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_refunds` ADD CONSTRAINT `payment_refunds_creator_id_fkey` FOREIGN KEY (`creator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_refunds` ADD CONSTRAINT `payment_refunds_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_refunds` ADD CONSTRAINT `payment_refunds_confirmed_by_id_fkey` FOREIGN KEY (`confirmed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_refunds` ADD CONSTRAINT `payment_refunds_bank_account_id_fkey` FOREIGN KEY (`bank_account_id`) REFERENCES `organization_bank_accounts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_reversals` ADD CONSTRAINT `payment_reversals_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_reversals` ADD CONSTRAINT `payment_reversals_creator_id_fkey` FOREIGN KEY (`creator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_reversals` ADD CONSTRAINT `payment_reversals_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_reversals` ADD CONSTRAINT `payment_reversals_confirmed_by_id_fkey` FOREIGN KEY (`confirmed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_disputes` ADD CONSTRAINT `payment_disputes_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_disputes` ADD CONSTRAINT `payment_disputes_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_disputes` ADD CONSTRAINT `payment_disputes_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_gateway_intents` ADD CONSTRAINT `payment_gateway_intents_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_gateway_intents` ADD CONSTRAINT `payment_gateway_intents_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_gateway_attempts` ADD CONSTRAINT `payment_gateway_attempts_intent_id_fkey` FOREIGN KEY (`intent_id`) REFERENCES `payment_gateway_intents`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_gateway_events` ADD CONSTRAINT `payment_gateway_events_intent_id_fkey` FOREIGN KEY (`intent_id`) REFERENCES `payment_gateway_intents`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bank_statement_imports` ADD CONSTRAINT `bank_statement_imports_bank_account_id_fkey` FOREIGN KEY (`bank_account_id`) REFERENCES `organization_bank_accounts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bank_statement_imports` ADD CONSTRAINT `bank_statement_imports_imported_by_id_fkey` FOREIGN KEY (`imported_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bank_statement_lines` ADD CONSTRAINT `bank_statement_lines_import_id_fkey` FOREIGN KEY (`import_id`) REFERENCES `bank_statement_imports`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bank_statement_lines` ADD CONSTRAINT `bank_statement_lines_bank_account_id_fkey` FOREIGN KEY (`bank_account_id`) REFERENCES `organization_bank_accounts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bank_reconciliation_matches` ADD CONSTRAINT `bank_reconciliation_matches_statement_line_id_fkey` FOREIGN KEY (`statement_line_id`) REFERENCES `bank_statement_lines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bank_reconciliation_matches` ADD CONSTRAINT `bank_reconciliation_matches_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bank_reconciliation_matches` ADD CONSTRAINT `bank_reconciliation_matches_refund_id_fkey` FOREIGN KEY (`refund_id`) REFERENCES `payment_refunds`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bank_reconciliation_matches` ADD CONSTRAINT `bank_reconciliation_matches_stipend_disbursement_id_fkey` FOREIGN KEY (`stipend_disbursement_id`) REFERENCES `stipend_disbursements`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `bank_reconciliation_matches` ADD CONSTRAINT `bank_reconciliation_matches_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stipend_disbursements` ADD CONSTRAINT `stipend_disbursements_stipend_id_fkey` FOREIGN KEY (`stipend_id`) REFERENCES `training_stipends`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stipend_disbursements` ADD CONSTRAINT `stipend_disbursements_enrollment_id_fkey` FOREIGN KEY (`enrollment_id`) REFERENCES `training_enrollments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stipend_disbursements` ADD CONSTRAINT `stipend_disbursements_bank_account_id_fkey` FOREIGN KEY (`bank_account_id`) REFERENCES `organization_bank_accounts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stipend_disbursements` ADD CONSTRAINT `stipend_disbursements_creator_id_fkey` FOREIGN KEY (`creator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stipend_disbursements` ADD CONSTRAINT `stipend_disbursements_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stipend_disbursements` ADD CONSTRAINT `stipend_disbursements_confirmed_by_id_fkey` FOREIGN KEY (`confirmed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `stipend_disbursements` ADD CONSTRAINT `stipend_disbursements_reversed_by_id_fkey` FOREIGN KEY (`reversed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_reminders` ADD CONSTRAINT `payment_reminders_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_reminders` ADD CONSTRAINT `payment_reminders_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `payment_reminders` ADD CONSTRAINT `payment_reminders_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `operational_payment_overrides` ADD CONSTRAINT `operational_payment_overrides_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

