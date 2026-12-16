-- DropForeignKey
ALTER TABLE `organization_document_numbers` DROP FOREIGN KEY `organization_document_numbers_document_type_fkey`;

-- AlterTable
ALTER TABLE `organization_document_numbering` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER', 'TICKET') NOT NULL,
    ADD PRIMARY KEY (`document_type`);

-- AlterTable
ALTER TABLE `organization_document_numbers` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER', 'BILL_OF_SUPPLY', 'PROFORMA_INVOICE', 'ADVANCE_REQUEST', 'DEBIT_NOTE', 'RECEIPT_VOUCHER', 'REFUND_VOUCHER', 'TICKET') NOT NULL,
    ADD PRIMARY KEY (`document_type`, `issuance_key`);

-- CreateTable
CREATE TABLE `support_categories` (
    `id` VARCHAR(30) NOT NULL,
    `parent_id` VARCHAR(30) NULL,
    `name` VARCHAR(100) NOT NULL,
    `color` CHAR(7) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `position` INTEGER NOT NULL DEFAULT 0,

    INDEX `support_categories_parent_id_active_position_idx`(`parent_id`, `active`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `support_priorities` (
    `id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `color` CHAR(7) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `position` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `support_priorities_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `support_status_displays` (
    `status` ENUM('OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'ON_HOLD', 'RESOLVED', 'CLOSED', 'REOPENED', 'CANCELLED') NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `color` CHAR(7) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `position` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`status`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `support_policy` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `submission_days` INTEGER NOT NULL DEFAULT 7,
    `tracking_days` INTEGER NOT NULL DEFAULT 30,
    `reopening_days` INTEGER NOT NULL DEFAULT 7,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `support_tickets` (
    `id` VARCHAR(30) NOT NULL,
    `number` VARCHAR(120) NOT NULL,
    `request_key` CHAR(64) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `type` ENUM('CUSTOMER_SUPPORT', 'INTERNAL_SUPPORT') NOT NULL,
    `source` ENUM('MANUAL', 'PHONE', 'EMAIL', 'WHATSAPP', 'WEB') NOT NULL,
    `status` ENUM('OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'ON_HOLD', 'RESOLVED', 'CLOSED', 'REOPENED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    `subject` VARCHAR(180) NOT NULL,
    `description` TEXT NOT NULL,
    `requester_name` VARCHAR(120) NOT NULL,
    `created_by_id` VARCHAR(30) NULL,
    `requester_id` VARCHAR(30) NULL,
    `client_id` VARCHAR(30) NULL,
    `contact_id` VARCHAR(30) NULL,
    `category_id` VARCHAR(30) NOT NULL,
    `subcategory_id` VARCHAR(30) NULL,
    `priority_id` VARCHAR(30) NOT NULL,
    `department_id` VARCHAR(30) NULL,
    `assignee_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `resolved_at` DATETIME(3) NULL,
    `closed_at` DATETIME(3) NULL,
    `cycle_started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `first_response_at` DATETIME(3) NULL,
    `resolution` TEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `support_tickets_number_key`(`number`),
    UNIQUE INDEX `support_tickets_request_key_key`(`request_key`),
    INDEX `support_tickets_created_at_id_idx`(`created_at`, `id`),
    INDEX `support_tickets_status_priority_id_created_at_idx`(`status`, `priority_id`, `created_at`),
    INDEX `support_tickets_assignee_id_status_idx`(`assignee_id`, `status`),
    INDEX `support_tickets_department_id_status_idx`(`department_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `support_events` (
    `id` VARCHAR(30) NOT NULL,
    `ticket_id` VARCHAR(30) NOT NULL,
    `actor_id` VARCHAR(30) NULL,
    `kind` ENUM('CREATED', 'ASSIGNED', 'REASSIGNED', 'CUSTOMER_REPLIED', 'EMPLOYEE_REPLIED', 'PRIVATE_NOTE_ADDED', 'STATUS_CHANGED', 'RESOLVED', 'CLOSED', 'REOPENED', 'TASK_LINKED', 'ATTACHMENT_ADDED', 'LINK_CREATED', 'LINK_REVOKED') NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `data` JSON NOT NULL,
    `elapsed_ms` BIGINT NULL,

    INDEX `support_events_ticket_id_created_at_id_idx`(`ticket_id`, `created_at`, `id`),
    INDEX `support_events_kind_created_at_idx`(`kind`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `support_messages` (
    `id` VARCHAR(30) NOT NULL,
    `ticket_id` VARCHAR(30) NOT NULL,
    `author_id` VARCHAR(30) NULL,
    `visibility` ENUM('PUBLIC', 'PRIVATE') NOT NULL,
    `body` TEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `support_messages_ticket_id_created_at_id_idx`(`ticket_id`, `created_at`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `support_attachments` (
    `id` VARCHAR(30) NOT NULL,
    `message_id` VARCHAR(30) NOT NULL,
    `media_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `support_attachments_media_id_key`(`media_id`),
    INDEX `support_attachments_message_id_idx`(`message_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `support_customer_links` (
    `id` VARCHAR(30) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `contact_id` VARCHAR(30) NULL,
    `ticket_id` VARCHAR(30) NULL,
    `issued_by_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,

    UNIQUE INDEX `support_customer_links_token_hash_key`(`token_hash`),
    INDEX `support_customer_links_client_id_ticket_id_idx`(`client_id`, `ticket_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `support_task_links` (
    `ticket_id` VARCHAR(30) NOT NULL,
    `task_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `support_task_links_task_id_key`(`task_id`),
    PRIMARY KEY (`ticket_id`, `task_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `support_references` (
    `id` VARCHAR(30) NOT NULL,
    `ticket_id` VARCHAR(30) NOT NULL,
    `primary_slot` INTEGER NULL,
    `lead_id` VARCHAR(30) NULL,
    `deal_id` VARCHAR(30) NULL,
    `quotation_revision_id` VARCHAR(30) NULL,
    `project_id` VARCHAR(30) NULL,
    `offering_id` VARCHAR(30) NULL,
    `enrollment_id` VARCHAR(30) NULL,
    `agreement_id` VARCHAR(30) NULL,
    `invoice_id` VARCHAR(30) NULL,
    `payment_id` VARCHAR(30) NULL,

    UNIQUE INDEX `support_references_ticket_id_primary_slot_key`(`ticket_id`, `primary_slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `organization_document_numbers` ADD CONSTRAINT `organization_document_numbers_document_type_fkey` FOREIGN KEY (`document_type`) REFERENCES `organization_document_numbering`(`document_type`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `support_categories` ADD CONSTRAINT `support_categories_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `support_categories`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_requester_id_fkey` FOREIGN KEY (`requester_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `client_contacts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `support_categories`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_subcategory_id_fkey` FOREIGN KEY (`subcategory_id`) REFERENCES `support_categories`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_priority_id_fkey` FOREIGN KEY (`priority_id`) REFERENCES `support_priorities`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_assignee_id_fkey` FOREIGN KEY (`assignee_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_events` ADD CONSTRAINT `support_events_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_events` ADD CONSTRAINT `support_events_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_messages` ADD CONSTRAINT `support_messages_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_messages` ADD CONSTRAINT `support_messages_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_attachments` ADD CONSTRAINT `support_attachments_message_id_fkey` FOREIGN KEY (`message_id`) REFERENCES `support_messages`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_attachments` ADD CONSTRAINT `support_attachments_media_id_fkey` FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_customer_links` ADD CONSTRAINT `support_customer_links_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_customer_links` ADD CONSTRAINT `support_customer_links_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `client_contacts`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_customer_links` ADD CONSTRAINT `support_customer_links_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_customer_links` ADD CONSTRAINT `support_customer_links_issued_by_id_fkey` FOREIGN KEY (`issued_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_task_links` ADD CONSTRAINT `support_task_links_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_task_links` ADD CONSTRAINT `support_task_links_task_id_fkey` FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_references` ADD CONSTRAINT `support_references_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_references` ADD CONSTRAINT `support_references_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_references` ADD CONSTRAINT `support_references_deal_id_fkey` FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_references` ADD CONSTRAINT `support_references_quotation_revision_id_fkey` FOREIGN KEY (`quotation_revision_id`) REFERENCES `quotation_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_references` ADD CONSTRAINT `support_references_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_references` ADD CONSTRAINT `support_references_offering_id_fkey` FOREIGN KEY (`offering_id`) REFERENCES `service_offerings`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_references` ADD CONSTRAINT `support_references_enrollment_id_fkey` FOREIGN KEY (`enrollment_id`) REFERENCES `training_enrollments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_references` ADD CONSTRAINT `support_references_agreement_id_fkey` FOREIGN KEY (`agreement_id`) REFERENCES `billing_agreements`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_references` ADD CONSTRAINT `support_references_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `support_references` ADD CONSTRAINT `support_references_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE support_tickets ADD CONSTRAINT support_ticket_context CHECK (
  (type = 'CUSTOMER_SUPPORT' AND client_id IS NOT NULL AND requester_id IS NULL) OR
  (type = 'INTERNAL_SUPPORT' AND created_by_id IS NOT NULL AND requester_id IS NOT NULL)
), ADD CONSTRAINT support_ticket_contact_context CHECK (contact_id IS NULL OR client_id IS NOT NULL),
   ADD CONSTRAINT support_ticket_assignment CHECK (assignee_id IS NULL OR department_id IS NOT NULL);

ALTER TABLE support_references ADD CONSTRAINT support_reference_target CHECK (
  (lead_id IS NOT NULL) + (deal_id IS NOT NULL) + (quotation_revision_id IS NOT NULL)
  + (project_id IS NOT NULL) + (offering_id IS NOT NULL) + (enrollment_id IS NOT NULL)
  + (agreement_id IS NOT NULL) + (invoice_id IS NOT NULL) + (payment_id IS NOT NULL) = 1
), ADD CONSTRAINT support_primary_reference_slot CHECK (primary_slot IS NULL OR primary_slot = 1);

CREATE TRIGGER support_ticket_identity BEFORE UPDATE ON support_tickets FOR EACH ROW
BEGIN
  IF OLD.id <> NEW.id OR OLD.number <> NEW.number OR OLD.request_key <> NEW.request_key OR OLD.request_hash <> NEW.request_hash THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ticket identity is immutable';
  END IF;
END;

CREATE TRIGGER support_events_no_update BEFORE UPDATE ON support_events FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ticket event history is immutable';
END;

CREATE TRIGGER support_events_no_delete BEFORE DELETE ON support_events FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ticket event history is immutable';
END;

CREATE TRIGGER support_messages_no_update BEFORE UPDATE ON support_messages FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ticket message content and visibility are immutable';
END;

CREATE TRIGGER support_messages_no_delete BEFORE DELETE ON support_messages FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ticket messages are immutable';
END;

CREATE TRIGGER support_task_links_no_delete BEFORE DELETE ON support_task_links FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Support Task attribution is immutable';
END;

CREATE TRIGGER support_task_links_no_update BEFORE UPDATE ON support_task_links FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Support Task attribution is immutable';
END;

INSERT INTO permissions (id, code, name, module, action, description, status, created_at, updated_at) VALUES
  ('p14001','support_tickets.view','View scoped support tickets','support','view','View scoped support tickets','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14002','support_tickets.create','Create tickets and link CRM context','support','create','Create tickets and link CRM context','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14003','support_tickets.assign','Assign and reassign support tickets','support','assign','Assign and reassign support tickets','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14004','support_tickets.lifecycle','Control ticket lifecycle','support','lifecycle','Control ticket lifecycle','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14005','support_tickets.override_reopening','Reopen tickets outside the configured window','support','override_reopening','Reopen tickets outside the configured window','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14006','support_tickets.reply','Publish employee replies','support','reply','Publish employee replies','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14007','support_tickets.private_note','Read and add internal notes','support','private_note','Read and add internal notes','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14008','support_tickets.attachment','Upload and download ticket attachments','support','attachment','Upload and download ticket attachments','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14009','support_tickets.customer_link','Issue and revoke customer links','support','customer_link','Issue and revoke customer links','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14010','support_tickets.link_task','Create and link CRM Tasks','support','link_task','Create and link CRM Tasks','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14011','support_tickets.settings','Manage support configuration','support','settings','Manage support configuration','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14012','support_tickets.reports','View scoped support metrics and reports','support','reports','View scoped support metrics and reports','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p14013','support_tickets.export','Export scoped support reports','support','export','Export scoped support reports','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3));
