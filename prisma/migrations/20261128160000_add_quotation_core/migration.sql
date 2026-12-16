-- CreateTable
CREATE TABLE `quotations` (
    `id` VARCHAR(30) NOT NULL,
    `draft_reference` VARCHAR(32) NOT NULL,
    `number` VARCHAR(64) NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `deal_id` VARCHAR(30) NULL,
    `lead_id` VARCHAR(30) NULL,
    `department_id` VARCHAR(30) NOT NULL,
    `assigned_to_id` VARCHAR(30) NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deal_terms` JSON NULL,

    UNIQUE INDEX `quotations_draft_reference_key`(`draft_reference`),
    UNIQUE INDEX `quotations_number_key`(`number`),
    INDEX `quotations_department_id_created_at_idx`(`department_id`, `created_at`),
    INDEX `quotations_assigned_to_id_created_at_idx`(`assigned_to_id`, `created_at`),
    INDEX `quotations_client_id_created_at_idx`(`client_id`, `created_at`),
    INDEX `quotations_deal_id_created_at_idx`(`deal_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_revisions` (
    `id` VARCHAR(30) NOT NULL,
    `quotation_id` VARCHAR(30) NOT NULL,
    `revision` INTEGER NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `commercial_version` INTEGER NOT NULL DEFAULT 1,
    `current` BOOLEAN NOT NULL DEFAULT true,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVAL_REJECTED', 'APPROVED', 'ISSUED', 'SUPERSEDED', 'EXPIRED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `subject` VARCHAR(180) NOT NULL,
    `quotation_date` DATE NOT NULL,
    `valid_until` DATE NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `grand_total` DECIMAL(16, 2) NOT NULL,
    `contact_id` VARCHAR(30) NULL,
    `address_id` VARCHAR(30) NULL,
    `prepared_by_id` VARCHAR(30) NOT NULL,
    `updated_by_id` VARCHAR(30) NOT NULL,
    `terms` JSON NOT NULL,
    `totals` JSON NOT NULL,
    `internal_notes` TEXT NULL,
    `issued_snapshot` JSON NULL,
    `issued_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `quotation_revisions_current_status_quotation_date_idx`(`current`, `status`, `quotation_date`),
    INDEX `quotation_revisions_current_currency_grand_total_idx`(`current`, `currency`, `grand_total`),
    UNIQUE INDEX `quotation_revisions_quotation_id_revision_key`(`quotation_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_items` (
    `id` VARCHAR(30) NOT NULL,
    `revision_id` VARCHAR(30) NOT NULL,
    `key` VARCHAR(36) NOT NULL,
    `sort_order` INTEGER NOT NULL,
    `offering_id` VARCHAR(30) NULL,
    `plan_id` VARCHAR(30) NULL,
    `tax_version_id` VARCHAR(30) NULL,
    `quantity` DECIMAL(14, 4) NOT NULL,
    `rate` DECIMAL(18, 4) NOT NULL,
    `duration` DECIMAL(12, 4) NULL,
    `optional` BOOLEAN NOT NULL DEFAULT false,
    `selected` BOOLEAN NOT NULL DEFAULT true,
    `input` JSON NOT NULL,
    `source_snapshot` JSON NULL,
    `tax_snapshot` JSON NOT NULL,

    INDEX `quotation_items_revision_id_sort_order_idx`(`revision_id`, `sort_order`),
    UNIQUE INDEX `quotation_items_revision_id_key_key`(`revision_id`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_costs` (
    `id` VARCHAR(30) NOT NULL,
    `revision_id` VARCHAR(30) NOT NULL,
    `item_key` VARCHAR(36) NULL,
    `category` VARCHAR(30) NOT NULL,
    `description` VARCHAR(250) NOT NULL,
    `quantity` DECIMAL(14, 4) NOT NULL,
    `unit_cost` DECIMAL(18, 4) NOT NULL,
    `retired_at` DATETIME(3) NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quotation_costs_revision_id_retired_at_idx`(`revision_id`, `retired_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_approval_rules` (
    `id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NULL,
    `active` BOOLEAN NOT NULL DEFAULT false,
    `priority` INTEGER NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `amount` DECIMAL(16, 2) NULL,
    `currency` CHAR(3) NULL,
    `discount` DECIMAL(7, 4) NULL,
    `match_mode` VARCHAR(3) NOT NULL,
    `department_ids` JSON NOT NULL,
    `business_types` JSON NOT NULL,
    `role_ids` JSON NOT NULL,
    `updated_by_id` VARCHAR(30) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `quotation_approval_rules_priority_key`(`priority`),
    INDEX `quotation_approval_rules_active_priority_idx`(`active`, `priority`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_approvals` (
    `id` VARCHAR(30) NOT NULL,
    `revision_id` VARCHAR(30) NOT NULL,
    `rule_id` VARCHAR(30) NOT NULL,
    `action` VARCHAR(16) NOT NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `commercial_version` INTEGER NOT NULL,
    `coverage_key` CHAR(64) NOT NULL,
    `snapshot` JSON NOT NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quotation_approvals_revision_id_created_at_id_idx`(`revision_id`, `created_at`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_activities` (
    `id` VARCHAR(30) NOT NULL,
    `revision_id` VARCHAR(30) NOT NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `action` VARCHAR(32) NOT NULL,
    `previous_status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVAL_REJECTED', 'APPROVED', 'ISSUED', 'SUPERSEDED', 'EXPIRED', 'CANCELLED') NULL,
    `next_status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVAL_REJECTED', 'APPROVED', 'ISSUED', 'SUPERSEDED', 'EXPIRED', 'CANCELLED') NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quotation_activities_revision_id_created_at_id_idx`(`revision_id`, `created_at`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_deal_id_fkey` FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_assigned_to_id_fkey` FOREIGN KEY (`assigned_to_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_revisions` ADD CONSTRAINT `quotation_revisions_quotation_id_fkey` FOREIGN KEY (`quotation_id`) REFERENCES `quotations`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_revisions` ADD CONSTRAINT `quotation_revisions_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `client_contacts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_revisions` ADD CONSTRAINT `quotation_revisions_address_id_fkey` FOREIGN KEY (`address_id`) REFERENCES `client_addresses`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_revisions` ADD CONSTRAINT `quotation_revisions_prepared_by_id_fkey` FOREIGN KEY (`prepared_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_revisions` ADD CONSTRAINT `quotation_revisions_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_items` ADD CONSTRAINT `quotation_items_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `quotation_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_items` ADD CONSTRAINT `quotation_items_offering_id_fkey` FOREIGN KEY (`offering_id`) REFERENCES `service_offerings`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_items` ADD CONSTRAINT `quotation_items_plan_id_offering_id_fkey` FOREIGN KEY (`plan_id`, `offering_id`) REFERENCES `offering_plans`(`id`, `offering_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_items` ADD CONSTRAINT `quotation_items_tax_version_id_fkey` FOREIGN KEY (`tax_version_id`) REFERENCES `organization_tax_versions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_costs` ADD CONSTRAINT `quotation_costs_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `quotation_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_costs` ADD CONSTRAINT `quotation_costs_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_approval_rules` ADD CONSTRAINT `quotation_approval_rules_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_approvals` ADD CONSTRAINT `quotation_approvals_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `quotation_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_approvals` ADD CONSTRAINT `quotation_approvals_rule_id_fkey` FOREIGN KEY (`rule_id`) REFERENCES `quotation_approval_rules`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_approvals` ADD CONSTRAINT `quotation_approvals_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_activities` ADD CONSTRAINT `quotation_activities_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `quotation_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `quotation_activities` ADD CONSTRAINT `quotation_activities_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
