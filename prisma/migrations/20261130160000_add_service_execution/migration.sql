-- DropForeignKey
ALTER TABLE `organization_document_numbers` DROP FOREIGN KEY `organization_document_numbers_document_type_fkey`;

-- AlterTable
ALTER TABLE `organization_document_numbering` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER') NOT NULL,
    ADD PRIMARY KEY (`document_type`);

-- AlterTable
ALTER TABLE `organization_document_numbers` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER') NOT NULL,
    ADD PRIMARY KEY (`document_type`, `issuance_key`);

-- AlterTable
ALTER TABLE `tasks` ADD COLUMN `milestone_id` VARCHAR(30) NULL,
    ADD COLUMN `project_id` VARCHAR(30) NULL,
    ADD COLUMN `work_type` ENUM('INTERNAL', 'DEVELOPMENT', 'COURSE', 'INTERNSHIP') NOT NULL DEFAULT 'INTERNAL';

-- AlterTable
ALTER TABLE `document_templates` MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER') NOT NULL;

-- AlterTable
ALTER TABLE `document_template_defaults` DROP PRIMARY KEY,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER') NOT NULL,
    ADD PRIMARY KEY (`document_type`);

-- AlterTable
ALTER TABLE `commercial_documents` DROP CHECK `commercial_documents_exact_revision`;

ALTER TABLE `commercial_documents` ADD COLUMN `change_order_revision_id` VARCHAR(30) NULL,
    MODIFY `document_type` ENUM('QUOTATION', 'PROPOSAL', 'PROJECT', 'INVOICE', 'PAYMENT_RECEIPT', 'CREDIT_NOTE', 'CHANGE_ORDER') NOT NULL;

-- CreateTable
CREATE TABLE `projects` (
    `id` VARCHAR(30) NOT NULL,
    `draft_reference` VARCHAR(32) NOT NULL,
    `number` VARCHAR(64) NULL,
    `name` VARCHAR(180) NOT NULL,
    `description` TEXT NULL,
    `scope` TEXT NULL,
    `notes` TEXT NULL,
    `category` VARCHAR(80) NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `deal_id` VARCHAR(30) NULL,
    `acceptance_id` VARCHAR(30) NULL,
    `source` ENUM('DIRECT', 'DEAL', 'ACCEPTED_QUOTATION') NOT NULL,
    `agreement` JSON NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `department_id` VARCHAR(30) NOT NULL,
    `manager_id` VARCHAR(30) NOT NULL,
    `responsible_id` VARCHAR(30) NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `priority` ENUM('LOW', 'MEDIUM', 'HIGH', 'URGENT') NOT NULL DEFAULT 'MEDIUM',
    `status` ENUM('DRAFT', 'PLANNED', 'IN_PROGRESS', 'ON_HOLD', 'IN_REVIEW', 'COMPLETED', 'CLOSED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `progress_method` ENUM('TASKS', 'MILESTONES', 'MANUAL') NOT NULL DEFAULT 'TASKS',
    `manual_progress` INTEGER NOT NULL DEFAULT 0,
    `planned_cost` DECIMAL(16, 2) NULL,
    `estimated_hours` DECIMAL(9, 2) NULL,
    `planned_start` DATE NULL,
    `planned_end` DATE NULL,
    `actual_start` DATETIME(3) NULL,
    `actual_end` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `projects_draft_reference_key`(`draft_reference`),
    UNIQUE INDEX `projects_number_key`(`number`),
    INDEX `projects_department_id_status_planned_end_idx`(`department_id`, `status`, `planned_end`),
    INDEX `projects_client_id_created_at_idx`(`client_id`, `created_at`),
    INDEX `projects_deal_id_created_at_idx`(`deal_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `project_allocations` (
    `id` VARCHAR(30) NOT NULL,
    `project_id` VARCHAR(30) NOT NULL,
    `acceptance_id` VARCHAR(30) NULL,
    `deal_revenue_id` VARCHAR(30) NULL,
    `line_key` VARCHAR(40) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `net` DECIMAL(16, 2) NOT NULL,
    `tax` DECIMAL(16, 2) NOT NULL,
    `total` DECIMAL(16, 2) NOT NULL,
    `snapshot` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `project_allocations_deal_revenue_id_key`(`deal_revenue_id`),
    UNIQUE INDEX `project_allocations_acceptance_id_line_key_key`(`acceptance_id`, `line_key`),
    UNIQUE INDEX `project_allocations_project_id_line_key_key`(`project_id`, `line_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `project_members` (
    `id` VARCHAR(30) NOT NULL,
    `project_id` VARCHAR(30) NOT NULL,
    `employee_id` VARCHAR(30) NOT NULL,
    `department_id` VARCHAR(30) NOT NULL,
    `role` VARCHAR(80) NOT NULL,
    `start_on` DATE NOT NULL,
    `end_on` DATE NULL,
    `estimated_hours` DECIMAL(9, 2) NULL,
    `active_slot` INTEGER NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ended_at` DATETIME(3) NULL,

    INDEX `project_members_employee_id_active_slot_idx`(`employee_id`, `active_slot`),
    UNIQUE INDEX `project_members_project_id_employee_id_active_slot_key`(`project_id`, `employee_id`, `active_slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `project_milestones` (
    `id` VARCHAR(30) NOT NULL,
    `project_id` VARCHAR(30) NOT NULL,
    `responsible_id` VARCHAR(30) NULL,
    `name` VARCHAR(160) NOT NULL,
    `description` TEXT NULL,
    `criteria` TEXT NULL,
    `display_order` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
    `required` BOOLEAN NOT NULL DEFAULT true,
    `weight` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `progress` INTEGER NOT NULL DEFAULT 0,
    `planned_start` DATE NULL,
    `planned_end` DATE NULL,
    `actual_start` DATETIME(3) NULL,
    `actual_end` DATETIME(3) NULL,
    `estimated_hours` DECIMAL(9, 2) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `project_milestones_project_id_display_order_idx`(`project_id`, `display_order`),
    UNIQUE INDEX `project_milestones_id_project_id_key`(`id`, `project_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `project_dependencies` (
    `project_id` VARCHAR(30) NOT NULL,
    `requires_id` VARCHAR(30) NOT NULL,

    PRIMARY KEY (`project_id`, `requires_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `project_milestone_dependencies` (
    `milestone_id` VARCHAR(30) NOT NULL,
    `requires_id` VARCHAR(30) NOT NULL,
    `project_id` VARCHAR(30) NOT NULL,

    PRIMARY KEY (`milestone_id`, `requires_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `project_deliverables` (
    `id` VARCHAR(30) NOT NULL,
    `project_id` VARCHAR(30) NOT NULL,
    `milestone_id` VARCHAR(30) NULL,
    `responsible_id` VARCHAR(30) NULL,
    `title` VARCHAR(160) NOT NULL,
    `description` TEXT NULL,
    `planned_on` DATE NULL,
    `required` BOOLEAN NOT NULL DEFAULT true,
    `status` ENUM('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'DRAFT',
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `project_deliverables_project_id_status_idx`(`project_id`, `status`),
    UNIQUE INDEX `project_deliverables_id_project_id_key`(`id`, `project_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `project_deliverable_revisions` (
    `id` VARCHAR(30) NOT NULL,
    `deliverable_id` VARCHAR(30) NOT NULL,
    `revision` INTEGER NOT NULL,
    `evidence` TEXT NOT NULL,
    `submitted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `submitted_by_id` VARCHAR(30) NOT NULL,
    `reviewed_at` DATETIME(3) NULL,
    `reviewed_by_id` VARCHAR(30) NULL,
    `notes` TEXT NULL,
    `status` ENUM('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'SUBMITTED',

    UNIQUE INDEX `project_deliverable_revisions_deliverable_id_revision_key`(`deliverable_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `project_documents` (
    `id` VARCHAR(30) NOT NULL,
    `project_id` VARCHAR(30) NOT NULL,
    `deliverable_id` VARCHAR(30) NULL,
    `expense_id` VARCHAR(30) NULL,
    `media_id` VARCHAR(30) NOT NULL,

    UNIQUE INDEX `project_documents_media_id_key`(`media_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_logs` (
    `id` VARCHAR(30) NOT NULL,
    `employee_id` VARCHAR(30) NOT NULL,
    `department_id` VARCHAR(30) NOT NULL,
    `work_type` ENUM('INTERNAL', 'DEVELOPMENT', 'COURSE', 'INTERNSHIP') NOT NULL,
    `project_id` VARCHAR(30) NULL,
    `milestone_id` VARCHAR(30) NULL,
    `task_id` VARCHAR(30) NULL,
    `description` VARCHAR(2000) NOT NULL,
    `work_date` DATE NOT NULL,
    `status` ENUM('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'DRAFT',
    `timer_state` ENUM('NONE', 'RUNNING', 'PAUSED', 'STOPPED') NOT NULL DEFAULT 'NONE',
    `running_employee_id` VARCHAR(30) NULL,
    `recorded_seconds` INTEGER NOT NULL DEFAULT 0,
    `operation_key` VARCHAR(64) NULL,
    `correction_of_id` VARCHAR(30) NULL,
    `cost_snapshot` JSON NULL,
    `reviewed_by_id` VARCHAR(30) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `review_reason` VARCHAR(500) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `work_logs_running_employee_id_key`(`running_employee_id`),
    UNIQUE INDEX `work_logs_correction_of_id_key`(`correction_of_id`),
    INDEX `work_logs_project_id_status_work_date_idx`(`project_id`, `status`, `work_date`),
    INDEX `work_logs_employee_id_work_date_idx`(`employee_id`, `work_date`),
    INDEX `work_logs_task_id_status_idx`(`task_id`, `status`),
    UNIQUE INDEX `work_logs_employee_id_operation_key_key`(`employee_id`, `operation_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_intervals` (
    `id` VARCHAR(30) NOT NULL,
    `work_log_id` VARCHAR(30) NOT NULL,
    `started_at` DATETIME(3) NOT NULL,
    `ended_at` DATETIME(3) NULL,

    INDEX `work_intervals_work_log_id_started_at_idx`(`work_log_id`, `started_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `employee_cost_rates` (
    `id` VARCHAR(30) NOT NULL,
    `employee_id` VARCHAR(30) NOT NULL,
    `effective_on` DATE NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `employee_cost_rates_employee_id_effective_on_key`(`employee_id`, `effective_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `project_expenses` (
    `id` VARCHAR(30) NOT NULL,
    `project_id` VARCHAR(30) NOT NULL,
    `milestone_id` VARCHAR(30) NULL,
    `category` VARCHAR(32) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `reference` VARCHAR(160) NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `spent_on` DATE NOT NULL,
    `created_by_id` VARCHAR(30) NOT NULL,

    UNIQUE INDEX `project_expenses_id_project_id_key`(`id`, `project_id`),
    INDEX `project_expenses_project_id_spent_on_idx`(`project_id`, `spent_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `change_orders` (
    `id` VARCHAR(30) NOT NULL,
    `project_id` VARCHAR(30) NOT NULL,
    `number` VARCHAR(64) NULL,
    `draft_reference` VARCHAR(32) NOT NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `change_orders_number_key`(`number`),
    UNIQUE INDEX `change_orders_draft_reference_key`(`draft_reference`),
    INDEX `change_orders_project_id_created_at_idx`(`project_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `change_order_revisions` (
    `id` VARCHAR(30) NOT NULL,
    `order_id` VARCHAR(30) NOT NULL,
    `revision` INTEGER NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `current` BOOLEAN NOT NULL DEFAULT true,
    `status` VARCHAR(22) NOT NULL DEFAULT 'DRAFT',
    `subject` VARCHAR(180) NOT NULL,
    `valid_until` DATE NOT NULL,
    `draft` JSON NOT NULL,
    `approval` JSON NULL,
    `issued_at` DATETIME(3) NULL,
    `issued_snapshot` JSON NULL,

    INDEX `change_order_revisions_current_status_idx`(`current`, `status`),
    UNIQUE INDEX `change_order_revisions_order_id_revision_key`(`order_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `change_order_acceptances` (
    `id` VARCHAR(30) NOT NULL,
    `order_id` VARCHAR(30) NOT NULL,
    `revision_id` VARCHAR(30) NOT NULL,
    `request_hash` CHAR(64) NOT NULL,
    `document_hash` CHAR(64) NOT NULL,
    `snapshot_hash` CHAR(64) NOT NULL,
    `snapshot` JSON NOT NULL,
    `channel` VARCHAR(20) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `designation` VARCHAR(120) NULL,
    `confirmed_at` DATETIME(3) NOT NULL,
    `recorded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `recorded_by_id` VARCHAR(30) NULL,
    `notes` TEXT NULL,

    UNIQUE INDEX `change_order_acceptances_order_id_key`(`order_id`),
    UNIQUE INDEX `change_order_acceptances_revision_id_key`(`revision_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `idx_tasks_execution` ON `tasks`(`work_type`, `project_id`, `milestone_id`, `deleted_at`);

-- CreateIndex
CREATE UNIQUE INDEX `commercial_documents_change_order_revision_id_key` ON `commercial_documents`(`change_order_revision_id`);


-- Keep all historical document owners and add Change Order ownership.
ALTER TABLE commercial_documents ADD CONSTRAINT commercial_documents_exact_revision CHECK (
  (document_type = 'QUOTATION' AND quotation_revision_id IS NOT NULL AND proposal_revision_id IS NULL AND change_order_revision_id IS NULL) OR
  (document_type = 'PROPOSAL' AND proposal_revision_id IS NOT NULL AND quotation_revision_id IS NULL AND change_order_revision_id IS NULL) OR
  (document_type = 'CHANGE_ORDER' AND change_order_revision_id IS NOT NULL AND quotation_revision_id IS NULL AND proposal_revision_id IS NULL)
);

ALTER TABLE projects
  ADD CONSTRAINT projects_immutable_source_shape CHECK (
    (source = 'DIRECT' AND deal_id IS NULL AND acceptance_id IS NULL) OR
    (source = 'DEAL' AND deal_id IS NOT NULL AND acceptance_id IS NULL) OR
    (source = 'ACCEPTED_QUOTATION' AND acceptance_id IS NOT NULL)),
  ADD CONSTRAINT projects_progress_range CHECK (manual_progress BETWEEN 0 AND 100);
ALTER TABLE project_allocations
  ADD CONSTRAINT project_allocations_exact_source CHECK (acceptance_id IS NULL OR deal_revenue_id IS NULL),
  ADD CONSTRAINT project_allocations_amounts CHECK (net >= 0 AND tax >= 0 AND total = net + tax);
ALTER TABLE project_milestones
  ADD CONSTRAINT project_milestones_progress_range CHECK (progress BETWEEN 0 AND 100 AND weight BETWEEN 0 AND 100);
ALTER TABLE project_documents ADD CONSTRAINT project_documents_one_section CHECK (deliverable_id IS NULL OR expense_id IS NULL);
ALTER TABLE project_dependencies ADD CONSTRAINT project_dependency_no_self CHECK (project_id <> requires_id);
ALTER TABLE project_milestone_dependencies ADD CONSTRAINT milestone_dependency_no_self CHECK (milestone_id <> requires_id);

ALTER TABLE tasks ADD CONSTRAINT tasks_execution_shape CHECK (
  (work_type = 'INTERNAL' AND project_id IS NULL AND milestone_id IS NULL) OR
  (work_type = 'DEVELOPMENT' AND project_id IS NOT NULL));
ALTER TABLE work_logs
  ADD CONSTRAINT work_logs_execution_shape CHECK (
    (work_type = 'INTERNAL' AND project_id IS NULL AND milestone_id IS NULL) OR
    (work_type = 'DEVELOPMENT' AND project_id IS NOT NULL)),
  ADD CONSTRAINT work_logs_running_employee CHECK (
    (timer_state = 'RUNNING' AND running_employee_id IS NOT NULL AND employee_id = running_employee_id) OR
    (timer_state <> 'RUNNING' AND running_employee_id IS NULL)),
  ADD CONSTRAINT work_logs_seconds CHECK (recorded_seconds >= 0);
ALTER TABLE work_intervals ADD CONSTRAINT work_intervals_chronology CHECK (ended_at IS NULL OR ended_at >= started_at);

-- The legacy Task timer writer already takes an exclusive users row lock.
-- Reject new legacy Development intervals and claims against the shared timer.
CREATE TRIGGER task_legacy_timer_execution_guard
BEFORE INSERT ON task_time_entries
FOR EACH ROW
BEGIN
  IF NEW.status = 'RUNNING' AND EXISTS (
    SELECT 1 FROM tasks WHERE id = NEW.task_id AND work_type = 'DEVELOPMENT'
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Use the shared Work Log timer for Development Tasks';
  END IF;
  IF NEW.status = 'RUNNING' AND EXISTS (
    SELECT 1 FROM work_logs WHERE running_employee_id = NEW.user_id
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A shared Work Log timer is already running';
  END IF;
END;

-- Define permissions. Grant assignment remains a separate authorized operation.
INSERT INTO permissions (id, code, name, module, action, status, created_at, updated_at)
SELECT CONCAT('p111', LEFT(SHA2(execution_permissions.code, 256), 24)), execution_permissions.code, name, module, action, 'ACTIVE', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM (
  SELECT 'execution_projects.view' AS code, 'View Projects' AS name, 'execution_projects' AS module, 'view' AS action
  UNION ALL SELECT 'execution_projects.create', 'Create Projects', 'execution_projects', 'create'
  UNION ALL SELECT 'execution_projects.edit', 'Edit Projects', 'execution_projects', 'edit'
  UNION ALL SELECT 'execution_projects.transition', 'Transition Projects', 'execution_projects', 'transition'
  UNION ALL SELECT 'execution_projects.manage_team', 'Manage Project teams', 'execution_projects', 'manage_team'
  UNION ALL SELECT 'execution_projects.manage_milestones', 'Manage Project milestones', 'execution_projects', 'manage_milestones'
  UNION ALL SELECT 'execution_projects.manage_deliverables', 'Manage Project deliverables', 'execution_projects', 'manage_deliverables'
  UNION ALL SELECT 'execution_projects.review_deliverables', 'Review Project deliverables', 'execution_projects', 'review_deliverables'
  UNION ALL SELECT 'execution_projects.manage_documents', 'Manage Project documents', 'execution_projects', 'manage_documents'
  UNION ALL SELECT 'execution_projects.view_commercial', 'View Project commercial terms', 'execution_projects', 'view_commercial'
  UNION ALL SELECT 'execution_projects.set_manual_progress', 'Set manual Project progress', 'execution_projects', 'set_manual_progress'
  UNION ALL SELECT 'execution_projects.view_costing', 'View Project costing', 'execution_projects', 'view_costing'
  UNION ALL SELECT 'execution_projects.manage_cost_estimates', 'Manage Project cost estimates', 'execution_projects', 'manage_cost_estimates'
  UNION ALL SELECT 'execution_projects.view_profitability', 'View Project profitability', 'execution_projects', 'view_profitability'
  UNION ALL SELECT 'execution_projects.manage_expenses', 'Record Project expenses', 'execution_projects', 'manage_expenses'
  UNION ALL SELECT 'work_logs.view', 'View Work Logs', 'work_logs', 'view'
  UNION ALL SELECT 'work_logs.record', 'Record Work Logs', 'work_logs', 'record'
  UNION ALL SELECT 'work_logs.review', 'Review Work Logs', 'work_logs', 'review'
  UNION ALL SELECT 'work_logs.manage_cost_rates', 'Manage employee cost rates', 'work_logs', 'manage_cost_rates'
  UNION ALL SELECT 'change_orders.view', 'View Change Orders', 'change_orders', 'view'
  UNION ALL SELECT 'change_orders.manage', 'Manage Change Orders', 'change_orders', 'manage'
  UNION ALL SELECT 'change_orders.approve', 'Approve Change Orders', 'change_orders', 'approve'
  UNION ALL SELECT 'change_orders.issue', 'Issue Change Orders', 'change_orders', 'issue'
  UNION ALL SELECT 'change_orders.share', 'Share Change Orders', 'change_orders', 'share'
  UNION ALL SELECT 'change_orders.record_acceptance', 'Record Change Order acceptance', 'change_orders', 'record_acceptance'
) AS execution_permissions
WHERE NOT EXISTS (SELECT 1 FROM permissions AS existing WHERE existing.code = execution_permissions.code);

-- AddForeignKey
ALTER TABLE `organization_document_numbers` ADD CONSTRAINT `organization_document_numbers_document_type_fkey` FOREIGN KEY (`document_type`) REFERENCES `organization_document_numbering`(`document_type`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_milestone_id_project_id_fkey` FOREIGN KEY (`milestone_id`, `project_id`) REFERENCES `project_milestones`(`id`, `project_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `commercial_documents` ADD CONSTRAINT `commercial_documents_change_order_revision_id_fkey` FOREIGN KEY (`change_order_revision_id`) REFERENCES `change_order_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `projects` ADD CONSTRAINT `projects_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `projects` ADD CONSTRAINT `projects_deal_id_fkey` FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `projects` ADD CONSTRAINT `projects_acceptance_id_fkey` FOREIGN KEY (`acceptance_id`) REFERENCES `quotation_acceptances`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `projects` ADD CONSTRAINT `projects_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `projects` ADD CONSTRAINT `projects_manager_id_fkey` FOREIGN KEY (`manager_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `projects` ADD CONSTRAINT `projects_responsible_id_fkey` FOREIGN KEY (`responsible_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `projects` ADD CONSTRAINT `projects_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_allocations` ADD CONSTRAINT `project_allocations_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_allocations` ADD CONSTRAINT `project_allocations_acceptance_id_fkey` FOREIGN KEY (`acceptance_id`) REFERENCES `quotation_acceptances`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_allocations` ADD CONSTRAINT `project_allocations_deal_revenue_id_fkey` FOREIGN KEY (`deal_revenue_id`) REFERENCES `deals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_members` ADD CONSTRAINT `project_members_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_members` ADD CONSTRAINT `project_members_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_members` ADD CONSTRAINT `project_members_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_milestones` ADD CONSTRAINT `project_milestones_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_milestones` ADD CONSTRAINT `project_milestones_responsible_id_fkey` FOREIGN KEY (`responsible_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_dependencies` ADD CONSTRAINT `project_dependencies_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_dependencies` ADD CONSTRAINT `project_dependencies_requires_id_fkey` FOREIGN KEY (`requires_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_milestone_dependencies` ADD CONSTRAINT `project_milestone_dependencies_milestone_id_project_id_fkey` FOREIGN KEY (`milestone_id`, `project_id`) REFERENCES `project_milestones`(`id`, `project_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_milestone_dependencies` ADD CONSTRAINT `project_milestone_dependencies_requires_id_project_id_fkey` FOREIGN KEY (`requires_id`, `project_id`) REFERENCES `project_milestones`(`id`, `project_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_deliverables` ADD CONSTRAINT `project_deliverables_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_deliverables` ADD CONSTRAINT `project_deliverables_milestone_id_project_id_fkey` FOREIGN KEY (`milestone_id`, `project_id`) REFERENCES `project_milestones`(`id`, `project_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_deliverables` ADD CONSTRAINT `project_deliverables_responsible_id_fkey` FOREIGN KEY (`responsible_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_deliverable_revisions` ADD CONSTRAINT `project_deliverable_revisions_deliverable_id_fkey` FOREIGN KEY (`deliverable_id`) REFERENCES `project_deliverables`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_deliverable_revisions` ADD CONSTRAINT `project_deliverable_revisions_submitted_by_id_fkey` FOREIGN KEY (`submitted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_deliverable_revisions` ADD CONSTRAINT `project_deliverable_revisions_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_documents` ADD CONSTRAINT `project_documents_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_documents` ADD CONSTRAINT `project_documents_deliverable_id_project_id_fkey` FOREIGN KEY (`deliverable_id`, `project_id`) REFERENCES `project_deliverables`(`id`, `project_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_documents` ADD CONSTRAINT `project_documents_media_id_fkey` FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_documents` ADD CONSTRAINT `project_documents_expense_id_project_id_fkey` FOREIGN KEY (`expense_id`, `project_id`) REFERENCES `project_expenses`(`id`, `project_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_milestone_id_project_id_fkey` FOREIGN KEY (`milestone_id`, `project_id`) REFERENCES `project_milestones`(`id`, `project_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_task_id_fkey` FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_correction_of_id_fkey` FOREIGN KEY (`correction_of_id`) REFERENCES `work_logs`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_intervals` ADD CONSTRAINT `work_intervals_work_log_id_fkey` FOREIGN KEY (`work_log_id`) REFERENCES `work_logs`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `employee_cost_rates` ADD CONSTRAINT `employee_cost_rates_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_expenses` ADD CONSTRAINT `project_expenses_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_expenses` ADD CONSTRAINT `project_expenses_milestone_id_project_id_fkey` FOREIGN KEY (`milestone_id`, `project_id`) REFERENCES `project_milestones`(`id`, `project_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `project_expenses` ADD CONSTRAINT `project_expenses_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `change_orders` ADD CONSTRAINT `change_orders_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `change_orders` ADD CONSTRAINT `change_orders_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `change_order_revisions` ADD CONSTRAINT `change_order_revisions_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `change_orders`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `change_order_acceptances` ADD CONSTRAINT `change_order_acceptances_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `change_orders`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `change_order_acceptances` ADD CONSTRAINT `change_order_acceptances_revision_id_fkey` FOREIGN KEY (`revision_id`) REFERENCES `change_order_revisions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `change_order_acceptances` ADD CONSTRAINT `change_order_acceptances_recorded_by_id_fkey` FOREIGN KEY (`recorded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
