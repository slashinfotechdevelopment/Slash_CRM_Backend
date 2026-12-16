-- CreateTable
CREATE TABLE `document_templates` (
    `id` VARCHAR(30) NOT NULL,
    `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE') NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NULL,
    `active` BOOLEAN NOT NULL DEFAULT false,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `document_templates_document_type_active_archived_at_idx`(`document_type`, `active`, `archived_at`),
    UNIQUE INDEX `document_templates_document_type_name_key`(`document_type`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_template_versions` (
    `id` VARCHAR(30) NOT NULL,
    `template_id` VARCHAR(30) NOT NULL,
    `version` INTEGER NOT NULL,
    `configuration` JSON NOT NULL,
    `published_at` DATETIME(3) NULL,
    `published_by_id` VARCHAR(30) NULL,

    UNIQUE INDEX `document_template_versions_template_id_version_key`(`template_id`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_template_defaults` (
    `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE') NOT NULL,
    `template_id` VARCHAR(30) NOT NULL,

    UNIQUE INDEX `document_template_defaults_template_id_key`(`template_id`),
    PRIMARY KEY (`document_type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `proposals` (
    `id` VARCHAR(30) NOT NULL,
    `draft_reference` VARCHAR(32) NOT NULL,
    `number` VARCHAR(64) NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `deal_id` VARCHAR(30) NULL,
    `quotation_revision_id` VARCHAR(30) NULL,
    `department_id` VARCHAR(30) NOT NULL,
    `assigned_to_id` VARCHAR(30) NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `proposals_draft_reference_key`(`draft_reference`),
    UNIQUE INDEX `proposals_number_key`(`number`),
    INDEX `proposals_department_id_created_at_idx`(`department_id`, `created_at`),
    INDEX `proposals_client_id_created_at_idx`(`client_id`, `created_at`),
    INDEX `proposals_deal_id_created_at_idx`(`deal_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `proposal_revisions` (
    `id` VARCHAR(30) NOT NULL,
    `proposal_id` VARCHAR(30) NOT NULL,
    `revision` INTEGER NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `current` BOOLEAN NOT NULL DEFAULT true,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `subject` VARCHAR(180) NOT NULL,
    `proposal_date` DATE NOT NULL,
    `valid_until` DATE NOT NULL,
    `prepared_by_id` VARCHAR(30) NOT NULL,
    `contact_id` VARCHAR(30) NULL,
    `content` JSON NOT NULL,
    `template_id` VARCHAR(30) NULL,
    `issued_at` DATETIME(3) NULL,
    `issued_snapshot` JSON NULL,

    INDEX `proposal_revisions_current_status_proposal_date_idx`(`current`, `status`, `proposal_date`),
    UNIQUE INDEX `proposal_revisions_proposal_id_revision_key`(`proposal_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commercial_documents` (
    `id` VARCHAR(30) NOT NULL,
    `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE') NOT NULL,
    `quotation_revision_id` VARCHAR(30) NULL,
    `proposal_revision_id` VARCHAR(30) NULL,
    `template_version_id` VARCHAR(30) NOT NULL,
    `provenance` VARCHAR(20) NOT NULL,
    `snapshot` JSON NOT NULL,
    `state` VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lease_id` CHAR(32) NULL,
    `lease_until` DATETIME(3) NULL,
    `rendered_at` DATETIME(3) NULL,
    `sha256` CHAR(64) NULL,
    `pdf_bytes` LONGBLOB NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `commercial_documents_quotation_revision_id_key`(`quotation_revision_id`),
    UNIQUE INDEX `commercial_documents_proposal_revision_id_key`(`proposal_revision_id`),
    INDEX `commercial_documents_state_lease_until_idx`(`state`, `lease_until`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commercial_links` (
    `id` VARCHAR(30) NOT NULL,
    `document_id` VARCHAR(30) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `capabilities` JSON NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by_id` VARCHAR(30) NOT NULL,

    UNIQUE INDEX `commercial_links_token_hash_key`(`token_hash`),
    INDEX `commercial_links_document_id_expires_at_idx`(`document_id`, `expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_responses` (
    `id` VARCHAR(30) NOT NULL,
    `revision_id` VARCHAR(30) NOT NULL,
    `link_id` VARCHAR(30) NULL,
    `action` VARCHAR(20) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `message` VARCHAR(2000) NULL,
    `actor_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `customer_responses_revision_id_created_at_idx`(`revision_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_selection_requests` (
    `id` VARCHAR(30) NOT NULL,
    `revision_id` VARCHAR(30) NOT NULL,
    `link_id` VARCHAR(30) NULL,
    `request_key` CHAR(64) NOT NULL,
    `coverage_key` CHAR(64) NOT NULL,
    `selection` JSON NOT NULL,
    `configuration` JSON NOT NULL,
    `rule` JSON NOT NULL,
    `state` VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    `submitted_by_id` VARCHAR(30) NULL,
    `decided_by_id` VARCHAR(30) NULL,
    `decision_reason` VARCHAR(500) NULL,
    `decided_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quotation_selection_requests_state_created_at_idx`(`state`, `created_at`),
    UNIQUE INDEX `quotation_selection_requests_revision_id_request_key_key`(`revision_id`, `request_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_acceptances` (
    `id` VARCHAR(30) NOT NULL,
    `quotation_id` VARCHAR(30) NOT NULL,
    `revision_id` VARCHAR(30) NOT NULL,
    `deal_id` VARCHAR(30) NULL,
    `document_id` VARCHAR(30) NOT NULL,
    `idempotency_key` CHAR(64) NOT NULL,
    `accepted_snapshot` JSON NOT NULL,
    `accepted_hash` CHAR(64) NOT NULL,
    `document_hash` CHAR(64) NOT NULL,
    `terms_hash` CHAR(64) NOT NULL,
    `customer_name` VARCHAR(150) NOT NULL,
    `designation` VARCHAR(120) NULL,
    `channel` VARCHAR(20) NOT NULL,
    `confirmed_at` DATETIME(3) NOT NULL,
    `recorded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `actor_id` VARCHAR(30) NULL,
    `notes` VARCHAR(2000) NULL,

    UNIQUE INDEX `quotation_acceptances_quotation_id_key`(`quotation_id`),
    UNIQUE INDEX `quotation_acceptances_revision_id_key`(`revision_id`),
    UNIQUE INDEX `quotation_acceptances_deal_id_key`(`deal_id`),
    UNIQUE INDEX `quotation_acceptances_document_id_key`(`document_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commercial_attachments` (
    `id` VARCHAR(30) NOT NULL,
    `proposal_revision_id` VARCHAR(30) NULL,
    `acceptance_id` VARCHAR(30) NULL,
    `media_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `commercial_attachments_proposal_revision_id_media_id_key`(`proposal_revision_id`, `media_id`),
    UNIQUE INDEX `commercial_attachments_acceptance_id_media_id_key`(`acceptance_id`, `media_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commercial_communications` (
    `id` VARCHAR(30) NOT NULL,
    `document_id` VARCHAR(30) NOT NULL,
    `link_id` VARCHAR(30) NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `channel` VARCHAR(20) NOT NULL,
    `state` VARCHAR(24) NOT NULL,
    `recipient` VARCHAR(191) NULL,
    `subject` VARCHAR(180) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,
    `retry_of_id` VARCHAR(30) NULL,

    UNIQUE INDEX `commercial_communications_retry_of_id_key`(`retry_of_id`),
    INDEX `commercial_communications_document_id_created_at_idx`(`document_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `document_template_versions` ADD CONSTRAINT `document_template_versions_published_by_id_fkey` FOREIGN KEY (`published_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `document_template_versions` ADD CONSTRAINT `document_template_versions_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `document_templates`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `document_template_defaults` ADD CONSTRAINT `document_template_defaults_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `document_templates`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `proposals` ADD CONSTRAINT `proposals_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `proposals` ADD CONSTRAINT `proposals_deal_id_fkey` FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `proposals` ADD CONSTRAINT `proposals_quotation_revision_id_fkey` FOREIGN KEY (`quotation_revision_id`) REFERENCES `quotation_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `proposals` ADD CONSTRAINT `proposals_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `proposals` ADD CONSTRAINT `proposals_assigned_to_id_fkey` FOREIGN KEY (`assigned_to_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `proposals` ADD CONSTRAINT `proposals_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `proposal_revisions` ADD CONSTRAINT `proposal_revisions_proposal_id_fkey` FOREIGN KEY (`proposal_id`) REFERENCES `proposals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `proposal_revisions` ADD CONSTRAINT `proposal_revisions_prepared_by_id_fkey` FOREIGN KEY (`prepared_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `proposal_revisions` ADD CONSTRAINT `proposal_revisions_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `client_contacts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_documents` ADD CONSTRAINT `commercial_documents_quotation_revision_id_fkey` FOREIGN KEY (`quotation_revision_id`) REFERENCES `quotation_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_documents` ADD CONSTRAINT `commercial_documents_proposal_revision_id_fkey` FOREIGN KEY (`proposal_revision_id`) REFERENCES `proposal_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_documents` ADD CONSTRAINT `commercial_documents_template_version_id_fkey` FOREIGN KEY (`template_version_id`) REFERENCES `document_template_versions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_links` ADD CONSTRAINT `commercial_links_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_links` ADD CONSTRAINT `commercial_links_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `commercial_documents`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `customer_responses` ADD CONSTRAINT `customer_responses_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `customer_responses` ADD CONSTRAINT `customer_responses_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `quotation_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `customer_responses` ADD CONSTRAINT `customer_responses_link_id_fkey` FOREIGN KEY (`link_id`) REFERENCES `commercial_links`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_selection_requests` ADD CONSTRAINT `quotation_selection_requests_submitted_by_id_fkey` FOREIGN KEY (`submitted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_selection_requests` ADD CONSTRAINT `quotation_selection_requests_decided_by_id_fkey` FOREIGN KEY (`decided_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_selection_requests` ADD CONSTRAINT `quotation_selection_requests_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `quotation_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_selection_requests` ADD CONSTRAINT `quotation_selection_requests_link_id_fkey` FOREIGN KEY (`link_id`) REFERENCES `commercial_links`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_acceptances` ADD CONSTRAINT `quotation_acceptances_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_acceptances` ADD CONSTRAINT `quotation_acceptances_quotation_id_fkey` FOREIGN KEY (`quotation_id`) REFERENCES `quotations`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_acceptances` ADD CONSTRAINT `quotation_acceptances_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `quotation_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_acceptances` ADD CONSTRAINT `quotation_acceptances_deal_id_fkey` FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_acceptances` ADD CONSTRAINT `quotation_acceptances_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `commercial_documents`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_attachments` ADD CONSTRAINT `commercial_attachments_proposal_revision_id_fkey` FOREIGN KEY (`proposal_revision_id`) REFERENCES `proposal_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_attachments` ADD CONSTRAINT `commercial_attachments_acceptance_id_fkey` FOREIGN KEY (`acceptance_id`) REFERENCES `quotation_acceptances`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_attachments` ADD CONSTRAINT `commercial_attachments_media_id_fkey` FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_communications` ADD CONSTRAINT `commercial_communications_retry_of_id_fkey` FOREIGN KEY (`retry_of_id`) REFERENCES `commercial_communications`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_communications` ADD CONSTRAINT `commercial_communications_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_communications` ADD CONSTRAINT `commercial_communications_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `commercial_documents`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_communications` ADD CONSTRAINT `commercial_communications_link_id_fkey` FOREIGN KEY (`link_id`) REFERENCES `commercial_links`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Constrain exclusive ownership and immutable PDF availability.
ALTER TABLE `commercial_documents`
  ADD CONSTRAINT `commercial_documents_exact_revision` CHECK (
    (document_type = 'QUOTATION' AND quotation_revision_id IS NOT NULL AND proposal_revision_id IS NULL)
    OR (document_type = 'PROPOSAL' AND proposal_revision_id IS NOT NULL AND quotation_revision_id IS NULL)),
  ADD CONSTRAINT `commercial_documents_ready_bytes` CHECK (
    (state = 'READY' AND pdf_bytes IS NOT NULL AND sha256 IS NOT NULL AND rendered_at IS NOT NULL)
    OR (state IN ('PENDING', 'RENDERING', 'FAILED') AND pdf_bytes IS NULL AND sha256 IS NULL AND rendered_at IS NULL));

ALTER TABLE `commercial_attachments`
  ADD CONSTRAINT `commercial_attachments_exact_owner` CHECK (
    (proposal_revision_id IS NULL) <> (acceptance_id IS NULL));

