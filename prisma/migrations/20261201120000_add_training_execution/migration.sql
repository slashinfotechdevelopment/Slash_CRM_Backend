-- AlterTable
ALTER TABLE `tasks` ADD COLUMN `activity_id` VARCHAR(30) NULL,
    ADD COLUMN `batch_id` VARCHAR(30) NULL,
    ADD COLUMN `offering_id` VARCHAR(30) NULL,
    ADD COLUMN `placement_id` VARCHAR(30) NULL,
    ADD COLUMN `session_id` VARCHAR(30) NULL,
    ADD COLUMN `topic_id` VARCHAR(30) NULL,
    ADD COLUMN `training_kind` ENUM('COURSE', 'INTERNSHIP') NULL;

-- AlterTable
ALTER TABLE `work_logs` ADD COLUMN `activity_id` VARCHAR(30) NULL,
    ADD COLUMN `batch_id` VARCHAR(30) NULL,
    ADD COLUMN `offering_id` VARCHAR(30) NULL,
    ADD COLUMN `placement_id` VARCHAR(30) NULL,
    ADD COLUMN `session_id` VARCHAR(30) NULL,
    ADD COLUMN `topic_id` VARCHAR(30) NULL,
    ADD COLUMN `training_kind` ENUM('COURSE', 'INTERNSHIP') NULL;

-- CreateTable
CREATE TABLE `training_batches` (
    `id` VARCHAR(30) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(180) NOT NULL,
    `kind` ENUM('COURSE', 'INTERNSHIP') NOT NULL,
    `offering_id` VARCHAR(30) NOT NULL,
    `plan_id` VARCHAR(30) NULL,
    `department_id` VARCHAR(30) NOT NULL,
    `coordinator_id` VARCHAR(30) NOT NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `status` ENUM('DRAFT', 'PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CLOSED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `individual` BOOLEAN NOT NULL,
    `capacity` INTEGER NOT NULL,
    `delivery_mode` ENUM('ONLINE', 'OFFLINE', 'HYBRID') NOT NULL,
    `location` VARCHAR(500) NULL,
    `timezone` VARCHAR(80) NOT NULL,
    `planned_start` DATE NOT NULL,
    `planned_end` DATE NOT NULL,
    `actual_start` DATE NULL,
    `actual_end` DATE NULL,
    `duration_value` INTEGER NOT NULL,
    `duration_unit` ENUM('DAY', 'WEEK', 'MONTH') NOT NULL,
    `attendance_basis` ENUM('DAILY', 'SESSION') NOT NULL,
    `minimum_attendance` INTEGER NOT NULL,
    `minimum_evaluation` INTEGER NOT NULL,
    `require_activities` BOOLEAN NOT NULL,
    `require_syllabus` BOOLEAN NOT NULL,
    `certificate_available` BOOLEAN NOT NULL,
    `catalog` JSON NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `training_batches_code_key`(`code`),
    INDEX `training_batches_kind_status_planned_start_idx`(`kind`, `status`, `planned_start`),
    INDEX `training_batches_department_id_status_idx`(`department_id`, `status`),
    UNIQUE INDEX `training_batches_id_offering_id_kind_key`(`id`, `offering_id`, `kind`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_trainers` (
    `id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `employee_id` VARCHAR(30) NOT NULL,
    `active_slot` INTEGER NULL DEFAULT 1,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ended_at` DATETIME(3) NULL,

    UNIQUE INDEX `training_trainers_batch_id_employee_id_active_slot_key`(`batch_id`, `employee_id`, `active_slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_participants` (
    `id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(180) NOT NULL,
    `email` VARCHAR(254) NULL,
    `phone` VARCHAR(40) NULL,
    `notes` TEXT NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_enrollments` (
    `id` VARCHAR(30) NOT NULL,
    `participant_id` VARCHAR(30) NOT NULL,
    `client_id` VARCHAR(30) NOT NULL,
    `deal_id` VARCHAR(30) NULL,
    `acceptance_id` VARCHAR(30) NULL,
    `acceptance_line` VARCHAR(40) NULL,
    `deal_revenue_id` VARCHAR(30) NULL,
    `operation_key` VARCHAR(64) NOT NULL,
    `request_hash` VARCHAR(64) NOT NULL,
    `source` ENUM('DIRECT', 'DEAL', 'ACCEPTED_QUOTATION') NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `net` DECIMAL(14, 2) NOT NULL,
    `tax` DECIMAL(14, 2) NOT NULL,
    `total` DECIMAL(14, 2) NOT NULL,
    `financial_type` ENUM('FREE', 'FEE_BASED', 'STIPEND_BASED') NULL,
    `agreement` JSON NOT NULL,
    `stipend_amount` DECIMAL(14, 2) NULL,
    `stipend_frequency` ENUM('WEEKLY', 'MONTHLY', 'ONE_TIME') NULL,
    `stipend_conditions` TEXT NULL,
    `starts_on` DATE NOT NULL,
    `ends_on` DATE NOT NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `completed_on` DATE NULL,
    `result` ENUM('PASSED', 'FAILED') NULL,
    `certificate_eligible` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `training_enrollments_deal_revenue_id_key`(`deal_revenue_id`),
    UNIQUE INDEX `training_enrollments_operation_key_key`(`operation_key`),
    INDEX `training_enrollments_client_id_created_at_idx`(`client_id`, `created_at`),
    INDEX `training_enrollments_deal_id_idx`(`deal_id`),
    INDEX `training_enrollments_participant_id_created_at_idx`(`participant_id`, `created_at`),
    UNIQUE INDEX `training_enrollments_acceptance_id_acceptance_line_key`(`acceptance_id`, `acceptance_line`),
    UNIQUE INDEX `training_enrollments_id_participant_id_key`(`id`, `participant_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_placements` (
    `id` VARCHAR(30) NOT NULL,
    `enrollment_id` VARCHAR(30) NOT NULL,
    `participant_id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `active_slot` INTEGER NULL DEFAULT 1,
    `starts_on` DATE NOT NULL,
    `ends_on` DATE NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `training_placements_batch_id_starts_on_ends_on_idx`(`batch_id`, `starts_on`, `ends_on`),
    INDEX `training_placements_participant_id_starts_on_ends_on_idx`(`participant_id`, `starts_on`, `ends_on`),
    UNIQUE INDEX `training_placements_id_batch_id_key`(`id`, `batch_id`),
    UNIQUE INDEX `training_placements_enrollment_id_active_slot_key`(`enrollment_id`, `active_slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_enrollment_changes` (
    `id` VARCHAR(30) NOT NULL,
    `enrollment_id` VARCHAR(30) NOT NULL,
    `from_batch_id` VARCHAR(30) NOT NULL,
    `to_batch_id` VARCHAR(30) NULL,
    `kind` ENUM('TRANSFER', 'EXTENSION') NOT NULL,
    `effective_on` DATE NOT NULL,
    `reason` TEXT NOT NULL,
    `additional_terms` TEXT NULL,
    `approved_by_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `training_enrollment_changes_enrollment_id_effective_on_idx`(`enrollment_id`, `effective_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_rules` (
    `id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `weekdays` JSON NOT NULL,
    `start_time` CHAR(5) NOT NULL,
    `end_time` CHAR(5) NOT NULL,
    `starts_on` DATE NOT NULL,
    `ends_on` DATE NOT NULL,
    `timezone` VARCHAR(80) NOT NULL,
    `location` VARCHAR(500) NULL,
    `trainer_ids` JSON NOT NULL,
    `topic_id` VARCHAR(30) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `training_rules_batch_id_idx`(`batch_id`),
    UNIQUE INDEX `training_rules_id_batch_id_key`(`id`, `batch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_sessions` (
    `id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `rule_id` VARCHAR(30) NULL,
    `occurrence_on` DATE NULL,
    `topic_id` VARCHAR(30) NULL,
    `title` VARCHAR(180) NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `local_day` DATE NOT NULL,
    `location` VARCHAR(500) NULL,
    `status` ENUM('SCHEDULED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `training_sessions_batch_id_starts_at_ends_at_idx`(`batch_id`, `starts_at`, `ends_at`),
    INDEX `training_sessions_starts_at_ends_at_status_idx`(`starts_at`, `ends_at`, `status`),
    UNIQUE INDEX `training_sessions_id_batch_id_key`(`id`, `batch_id`),
    UNIQUE INDEX `training_sessions_rule_id_occurrence_on_key`(`rule_id`, `occurrence_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_session_trainers` (
    `session_id` VARCHAR(30) NOT NULL,
    `employee_id` VARCHAR(30) NOT NULL,

    INDEX `training_session_trainers_employee_id_idx`(`employee_id`),
    PRIMARY KEY (`session_id`, `employee_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_attendance` (
    `id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `placement_id` VARCHAR(30) NOT NULL,
    `session_id` VARCHAR(30) NULL,
    `slot` VARCHAR(40) NOT NULL,
    `day` DATE NOT NULL,
    `status` ENUM('PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'LEAVE') NOT NULL,
    `remarks` TEXT NULL,
    `marked_by_id` VARCHAR(30) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `training_attendance_batch_id_day_idx`(`batch_id`, `day`),
    UNIQUE INDEX `training_attendance_placement_id_slot_key`(`placement_id`, `slot`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_topics` (
    `id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `module_title` VARCHAR(180) NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `description` TEXT NULL,
    `position` INTEGER NOT NULL,
    `covered_at` DATETIME(3) NULL,
    `covered_by_id` VARCHAR(30) NULL,

    UNIQUE INDEX `training_topics_id_batch_id_key`(`id`, `batch_id`),
    UNIQUE INDEX `training_topics_batch_id_position_key`(`batch_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_activities` (
    `id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `topic_id` VARCHAR(30) NULL,
    `kind` ENUM('EXERCISE', 'ASSIGNMENT', 'PRACTICAL', 'WORK', 'OBJECTIVE', 'REPORT') NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `instructions` TEXT NOT NULL,
    `required` BOOLEAN NOT NULL,
    `due_on` DATE NULL,
    `supervision_task_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `training_activities_batch_id_idx`(`batch_id`),
    UNIQUE INDEX `training_activities_id_batch_id_key`(`id`, `batch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_submissions` (
    `id` VARCHAR(30) NOT NULL,
    `placement_id` VARCHAR(30) NOT NULL,
    `activity_id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `status` ENUM('PENDING', 'SUBMITTED', 'REVISION_REQUESTED', 'COMPLETED') NOT NULL,
    `evidence` TEXT NULL,
    `feedback` TEXT NULL,
    `reviewed_by_id` VARCHAR(30) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `training_submissions_id_batch_id_key`(`id`, `batch_id`),
    UNIQUE INDEX `training_submissions_placement_id_activity_id_key`(`placement_id`, `activity_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_assessments` (
    `id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `title` VARCHAR(180) NOT NULL,
    `maximum` DECIMAL(14, 2) NOT NULL,
    `required` BOOLEAN NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `training_assessments_batch_id_idx`(`batch_id`),
    UNIQUE INDEX `training_assessments_id_batch_id_key`(`id`, `batch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_evaluations` (
    `id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `placement_id` VARCHAR(30) NOT NULL,
    `assessment_id` VARCHAR(30) NOT NULL,
    `marks` DECIMAL(14, 2) NOT NULL,
    `grade` VARCHAR(40) NULL,
    `feedback` TEXT NULL,
    `evaluated_on` DATE NOT NULL,
    `evaluator_id` VARCHAR(30) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `training_evaluations_placement_id_assessment_id_key`(`placement_id`, `assessment_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_stipend_policy_versions` (
    `id` VARCHAR(30) NOT NULL,
    `enrollment_id` VARCHAR(30) NOT NULL,
    `starts_on` DATE NOT NULL,
    `eligible` BOOLEAN NOT NULL,
    `minimum_attendance` INTEGER NOT NULL,
    `conditions` TEXT NOT NULL,
    `reason` TEXT NOT NULL,
    `approved_by_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `training_stipend_policy_versions_id_enrollment_id_key`(`id`, `enrollment_id`),
    INDEX `training_stipend_policy_versions_period_history_idx`(`enrollment_id`, `starts_on`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_stipends` (
    `id` VARCHAR(30) NOT NULL,
    `enrollment_id` VARCHAR(30) NOT NULL,
    `period_start` DATE NOT NULL,
    `period_end` DATE NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `status` ENUM('CALCULATED', 'APPROVED', 'VOID') NOT NULL,
    `policy_id` VARCHAR(30) NULL,
    `decision_reason` TEXT NULL,
    `approved_by_id` VARCHAR(30) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `training_stipends_enrollment_id_period_start_key`(`enrollment_id`, `period_start`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_stipend_adjustments` (
    `id` VARCHAR(30) NOT NULL,
    `stipend_id` VARCHAR(30) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `reason` TEXT NOT NULL,
    `approved_by_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `training_stipend_adjustments_stipend_id_idx`(`stipend_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_documents` (
    `id` VARCHAR(30) NOT NULL,
    `batch_id` VARCHAR(30) NOT NULL,
    `submission_id` VARCHAR(30) NULL,
    `media_id` VARCHAR(30) NOT NULL,
    `label` VARCHAR(180) NOT NULL,
    `created_by_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `training_documents_media_id_key`(`media_id`),
    INDEX `training_documents_batch_id_created_at_idx`(`batch_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `training_schedule_locks` (
    `id` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `tasks_batch_id_work_type_idx` ON `tasks`(`batch_id`, `work_type`);

-- CreateIndex
CREATE INDEX `work_logs_batch_id_work_type_idx` ON `work_logs`(`batch_id`, `work_type`);

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_batch_id_offering_id_training_kind_fkey` FOREIGN KEY (`batch_id`, `offering_id`, `training_kind`) REFERENCES `training_batches`(`id`, `offering_id`, `kind`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_session_id_batch_id_fkey` FOREIGN KEY (`session_id`, `batch_id`) REFERENCES `training_sessions`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_topic_id_batch_id_fkey` FOREIGN KEY (`topic_id`, `batch_id`) REFERENCES `training_topics`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_placement_id_batch_id_fkey` FOREIGN KEY (`placement_id`, `batch_id`) REFERENCES `training_placements`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_activity_id_batch_id_fkey` FOREIGN KEY (`activity_id`, `batch_id`) REFERENCES `training_activities`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_batch_id_offering_id_training_kind_fkey` FOREIGN KEY (`batch_id`, `offering_id`, `training_kind`) REFERENCES `training_batches`(`id`, `offering_id`, `kind`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_session_id_batch_id_fkey` FOREIGN KEY (`session_id`, `batch_id`) REFERENCES `training_sessions`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_topic_id_batch_id_fkey` FOREIGN KEY (`topic_id`, `batch_id`) REFERENCES `training_topics`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_placement_id_batch_id_fkey` FOREIGN KEY (`placement_id`, `batch_id`) REFERENCES `training_placements`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `work_logs` ADD CONSTRAINT `work_logs_activity_id_batch_id_fkey` FOREIGN KEY (`activity_id`, `batch_id`) REFERENCES `training_activities`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_batches` ADD CONSTRAINT `training_batches_offering_id_fkey` FOREIGN KEY (`offering_id`) REFERENCES `service_offerings`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_batches` ADD CONSTRAINT `training_batches_plan_id_offering_id_fkey` FOREIGN KEY (`plan_id`, `offering_id`) REFERENCES `offering_plans`(`id`, `offering_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_batches` ADD CONSTRAINT `training_batches_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_batches` ADD CONSTRAINT `training_batches_coordinator_id_fkey` FOREIGN KEY (`coordinator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_batches` ADD CONSTRAINT `training_batches_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_trainers` ADD CONSTRAINT `training_trainers_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_trainers` ADD CONSTRAINT `training_trainers_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_participants` ADD CONSTRAINT `training_participants_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_enrollments` ADD CONSTRAINT `training_enrollments_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_enrollments` ADD CONSTRAINT `training_enrollments_participant_id_fkey` FOREIGN KEY (`participant_id`) REFERENCES `training_participants`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_enrollments` ADD CONSTRAINT `training_enrollments_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_enrollments` ADD CONSTRAINT `training_enrollments_deal_id_fkey` FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_enrollments` ADD CONSTRAINT `training_enrollments_deal_revenue_id_fkey` FOREIGN KEY (`deal_revenue_id`) REFERENCES `deals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_enrollments` ADD CONSTRAINT `training_enrollments_acceptance_id_fkey` FOREIGN KEY (`acceptance_id`) REFERENCES `quotation_acceptances`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_placements` ADD CONSTRAINT `training_placements_enrollment_id_participant_id_fkey` FOREIGN KEY (`enrollment_id`, `participant_id`) REFERENCES `training_enrollments`(`id`, `participant_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_placements` ADD CONSTRAINT `training_placements_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_enrollment_changes` ADD CONSTRAINT `training_enrollment_changes_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_enrollment_changes` ADD CONSTRAINT `training_enrollment_changes_enrollment_id_fkey` FOREIGN KEY (`enrollment_id`) REFERENCES `training_enrollments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_enrollment_changes` ADD CONSTRAINT `training_enrollment_changes_from_batch_id_fkey` FOREIGN KEY (`from_batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_enrollment_changes` ADD CONSTRAINT `training_enrollment_changes_to_batch_id_fkey` FOREIGN KEY (`to_batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_rules` ADD CONSTRAINT `training_rules_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_rules` ADD CONSTRAINT `training_rules_topic_id_batch_id_fkey` FOREIGN KEY (`topic_id`, `batch_id`) REFERENCES `training_topics`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_sessions` ADD CONSTRAINT `training_sessions_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_sessions` ADD CONSTRAINT `training_sessions_rule_id_batch_id_fkey` FOREIGN KEY (`rule_id`, `batch_id`) REFERENCES `training_rules`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_sessions` ADD CONSTRAINT `training_sessions_topic_id_batch_id_fkey` FOREIGN KEY (`topic_id`, `batch_id`) REFERENCES `training_topics`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_session_trainers` ADD CONSTRAINT `training_session_trainers_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_session_trainers` ADD CONSTRAINT `training_session_trainers_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `training_sessions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_attendance` ADD CONSTRAINT `training_attendance_marked_by_id_fkey` FOREIGN KEY (`marked_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_attendance` ADD CONSTRAINT `training_attendance_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_attendance` ADD CONSTRAINT `training_attendance_placement_id_batch_id_fkey` FOREIGN KEY (`placement_id`, `batch_id`) REFERENCES `training_placements`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_attendance` ADD CONSTRAINT `training_attendance_session_id_batch_id_fkey` FOREIGN KEY (`session_id`, `batch_id`) REFERENCES `training_sessions`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_topics` ADD CONSTRAINT `training_topics_covered_by_id_fkey` FOREIGN KEY (`covered_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_topics` ADD CONSTRAINT `training_topics_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_activities` ADD CONSTRAINT `training_activities_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_activities` ADD CONSTRAINT `training_activities_topic_id_batch_id_fkey` FOREIGN KEY (`topic_id`, `batch_id`) REFERENCES `training_topics`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_activities` ADD CONSTRAINT `training_activities_supervision_task_id_fkey` FOREIGN KEY (`supervision_task_id`) REFERENCES `tasks`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_submissions` ADD CONSTRAINT `training_submissions_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_submissions` ADD CONSTRAINT `training_submissions_placement_id_batch_id_fkey` FOREIGN KEY (`placement_id`, `batch_id`) REFERENCES `training_placements`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_submissions` ADD CONSTRAINT `training_submissions_activity_id_batch_id_fkey` FOREIGN KEY (`activity_id`, `batch_id`) REFERENCES `training_activities`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_assessments` ADD CONSTRAINT `training_assessments_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_evaluations` ADD CONSTRAINT `training_evaluations_evaluator_id_fkey` FOREIGN KEY (`evaluator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_evaluations` ADD CONSTRAINT `training_evaluations_placement_id_batch_id_fkey` FOREIGN KEY (`placement_id`, `batch_id`) REFERENCES `training_placements`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_evaluations` ADD CONSTRAINT `training_evaluations_assessment_id_batch_id_fkey` FOREIGN KEY (`assessment_id`, `batch_id`) REFERENCES `training_assessments`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_stipend_policy_versions` ADD CONSTRAINT `training_stipend_policy_versions_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_stipend_policy_versions` ADD CONSTRAINT `training_stipend_policy_versions_enrollment_id_fkey` FOREIGN KEY (`enrollment_id`) REFERENCES `training_enrollments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_stipends` ADD CONSTRAINT `training_stipends_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_stipends` ADD CONSTRAINT `training_stipends_enrollment_id_fkey` FOREIGN KEY (`enrollment_id`) REFERENCES `training_enrollments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_stipends` ADD CONSTRAINT `training_stipends_policy_id_enrollment_id_fkey` FOREIGN KEY (`policy_id`, `enrollment_id`) REFERENCES `training_stipend_policy_versions`(`id`, `enrollment_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_stipend_adjustments` ADD CONSTRAINT `training_stipend_adjustments_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_stipend_adjustments` ADD CONSTRAINT `training_stipend_adjustments_stipend_id_fkey` FOREIGN KEY (`stipend_id`) REFERENCES `training_stipends`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_documents` ADD CONSTRAINT `training_documents_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_documents` ADD CONSTRAINT `training_documents_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `training_batches`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_documents` ADD CONSTRAINT `training_documents_submission_id_batch_id_fkey` FOREIGN KEY (`submission_id`, `batch_id`) REFERENCES `training_submissions`(`id`, `batch_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `training_documents` ADD CONSTRAINT `training_documents_media_id_fkey` FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE tasks DROP CHECK tasks_execution_shape,
  ADD CONSTRAINT tasks_execution_shape CHECK (
    (work_type = 'INTERNAL' AND project_id IS NULL AND milestone_id IS NULL AND batch_id IS NULL) OR
    (work_type = 'DEVELOPMENT' AND project_id IS NOT NULL AND batch_id IS NULL) OR
    (work_type IN ('COURSE','INTERNSHIP') AND project_id IS NULL AND milestone_id IS NULL AND batch_id IS NOT NULL
      AND offering_id IS NOT NULL AND training_kind IS NOT NULL AND ((work_type = 'COURSE' AND training_kind = 'COURSE') OR (work_type = 'INTERNSHIP' AND training_kind = 'INTERNSHIP'))
      AND (work_type <> 'COURSE' OR activity_id IS NULL)
      AND (work_type <> 'INTERNSHIP' OR (session_id IS NULL AND topic_id IS NULL)))),
  ADD CONSTRAINT tasks_training_context CHECK (
    batch_id IS NOT NULL OR (offering_id IS NULL AND training_kind IS NULL AND session_id IS NULL
      AND topic_id IS NULL AND placement_id IS NULL AND activity_id IS NULL));

ALTER TABLE work_logs DROP CHECK work_logs_execution_shape,
  ADD CONSTRAINT work_logs_execution_shape CHECK (
    (work_type = 'INTERNAL' AND project_id IS NULL AND milestone_id IS NULL AND batch_id IS NULL) OR
    (work_type = 'DEVELOPMENT' AND project_id IS NOT NULL AND batch_id IS NULL) OR
    (work_type IN ('COURSE','INTERNSHIP') AND project_id IS NULL AND milestone_id IS NULL AND batch_id IS NOT NULL
      AND offering_id IS NOT NULL AND training_kind IS NOT NULL AND ((work_type = 'COURSE' AND training_kind = 'COURSE') OR (work_type = 'INTERNSHIP' AND training_kind = 'INTERNSHIP'))
      AND (work_type <> 'COURSE' OR activity_id IS NULL)
      AND (work_type <> 'INTERNSHIP' OR (session_id IS NULL AND topic_id IS NULL)))),
  ADD CONSTRAINT work_logs_training_context CHECK (
    batch_id IS NOT NULL OR (offering_id IS NULL AND training_kind IS NULL AND session_id IS NULL
      AND topic_id IS NULL AND placement_id IS NULL AND activity_id IS NULL));

INSERT INTO training_schedule_locks (id) VALUES (1);

ALTER TABLE training_batches ADD CONSTRAINT training_batch_values CHECK (
  capacity BETWEEN 1 AND 10000 AND (NOT individual OR capacity = 1)
  AND planned_start <= planned_end AND (actual_end IS NULL OR (actual_start IS NOT NULL AND actual_end >= actual_start))
  AND duration_value > 0 AND minimum_attendance BETWEEN 0 AND 100 AND minimum_evaluation BETWEEN 0 AND 100
  AND (kind <> 'INTERNSHIP' OR NOT require_syllabus));
ALTER TABLE training_enrollments ADD CONSTRAINT training_enrollment_values CHECK (
  starts_on <= ends_on AND net >= 0 AND tax >= 0 AND total = net + tax
  AND (financial_type IS NULL OR financial_type = 'FEE_BASED' OR total = 0)
  AND ((financial_type = 'STIPEND_BASED' AND stipend_amount IS NOT NULL AND stipend_amount > 0
         AND stipend_frequency IS NOT NULL AND stipend_conditions IS NOT NULL) OR
       ((financial_type IS NULL OR financial_type <> 'STIPEND_BASED') AND stipend_amount IS NULL
         AND stipend_frequency IS NULL AND stipend_conditions IS NULL))
  AND ((source = 'DIRECT' AND deal_id IS NULL AND deal_revenue_id IS NULL AND acceptance_id IS NULL AND acceptance_line IS NULL) OR
       (source = 'DEAL' AND deal_id IS NOT NULL AND deal_revenue_id IS NOT NULL AND deal_revenue_id = deal_id
         AND acceptance_id IS NULL AND acceptance_line IS NULL) OR
       (source = 'ACCEPTED_QUOTATION' AND deal_revenue_id IS NULL AND acceptance_id IS NOT NULL AND acceptance_line IS NOT NULL))
  AND ((completed_on IS NULL AND result IS NULL AND NOT certificate_eligible) OR
       (completed_on IS NOT NULL AND result IS NOT NULL AND (NOT certificate_eligible OR result = 'PASSED'))));
ALTER TABLE training_trainers ADD CONSTRAINT training_trainer_slot CHECK (
  (active_slot IS NULL AND ended_at IS NOT NULL AND ended_at >= started_at) OR
  (active_slot IS NOT NULL AND active_slot = 1 AND ended_at IS NULL));
ALTER TABLE training_placements ADD CONSTRAINT training_placement_slot CHECK (
  (active_slot IS NULL AND ends_on IS NOT NULL AND ends_on >= starts_on) OR
  (active_slot IS NOT NULL AND active_slot = 1 AND ends_on IS NULL));
ALTER TABLE training_sessions ADD CONSTRAINT training_session_dates CHECK (
  starts_at < ends_at AND ((rule_id IS NULL AND occurrence_on IS NULL) OR (rule_id IS NOT NULL AND occurrence_on IS NOT NULL)));
ALTER TABLE training_attendance ADD CONSTRAINT training_attendance_slot CHECK (
  (session_id IS NULL AND BINARY slot = BINARY CAST(day AS CHAR)) OR (session_id IS NOT NULL AND slot = session_id));
ALTER TABLE training_stipends ADD CONSTRAINT training_stipend_period CHECK (period_start <= period_end AND amount > 0);
ALTER TABLE training_stipend_policy_versions ADD CONSTRAINT training_stipend_attendance CHECK (minimum_attendance BETWEEN 0 AND 100);
ALTER TABLE training_assessments ADD CONSTRAINT training_assessment_maximum CHECK (maximum > 0);
ALTER TABLE training_evaluations ADD CONSTRAINT training_evaluation_marks CHECK (marks >= 0);

CREATE TRIGGER training_enrollment_sources_immutable BEFORE UPDATE ON training_enrollments FOR EACH ROW
BEGIN
  IF NOT (OLD.participant_id <=> NEW.participant_id AND OLD.client_id <=> NEW.client_id
    AND OLD.deal_id <=> NEW.deal_id AND OLD.deal_revenue_id <=> NEW.deal_revenue_id
    AND OLD.acceptance_id <=> NEW.acceptance_id AND OLD.acceptance_line <=> NEW.acceptance_line
    AND OLD.operation_key <=> NEW.operation_key AND OLD.request_hash <=> NEW.request_hash
    AND OLD.source <=> NEW.source AND OLD.currency <=> NEW.currency
    AND OLD.net <=> NEW.net AND OLD.tax <=> NEW.tax AND OLD.total <=> NEW.total
    AND OLD.financial_type <=> NEW.financial_type AND OLD.agreement <=> NEW.agreement
    AND OLD.stipend_amount <=> NEW.stipend_amount AND OLD.stipend_frequency <=> NEW.stipend_frequency
    AND OLD.stipend_conditions <=> NEW.stipend_conditions
    AND OLD.starts_on <=> NEW.starts_on AND OLD.ends_on <=> NEW.ends_on
    AND OLD.created_by_id <=> NEW.created_by_id AND OLD.created_at <=> NEW.created_at) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Training agreement and original period are immutable';
  END IF;
END;

CREATE TRIGGER training_legacy_timer_insert_guard
BEFORE INSERT ON task_time_entries FOR EACH ROW
BEGIN
  IF NEW.status = 'RUNNING' AND EXISTS (
    SELECT 1 FROM tasks WHERE id = NEW.task_id AND work_type IN ('COURSE','INTERNSHIP')
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Training work requires the shared timer';
  END IF;
END;

CREATE TRIGGER training_legacy_timer_update_guard
BEFORE UPDATE ON task_time_entries FOR EACH ROW
BEGIN
  IF NEW.status = 'RUNNING' AND EXISTS (
    SELECT 1 FROM tasks WHERE id = NEW.task_id AND work_type IN ('COURSE','INTERNSHIP')
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Training work requires the shared timer';
  END IF;
END;

INSERT INTO permissions (id, code, name, module, action, description, status, created_at, updated_at) VALUES
  ('p11201','execution_training.view','View training batches','execution_training','view','View training batches','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11202','execution_training.create','Create training batches','execution_training','create','Create training batches','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11203','execution_training.manage','Manage training batches and trainers','execution_training','manage','Manage training batches and trainers','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11204','execution_training.enroll','Manage participant profiles and enrollments','execution_training','enroll','Manage participant profiles and enrollments','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11205','execution_training.schedule','Schedule training sessions','execution_training','schedule','Schedule training sessions','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11206','execution_training.attendance','Mark and correct participant attendance','execution_training','attendance','Mark and correct participant attendance','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11207','execution_training.learning','Manage syllabus, activities and assessments','execution_training','learning','Manage syllabus, activities and assessments','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11208','execution_training.complete','Approve participant completion','execution_training','complete','Approve participant completion','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11209','execution_training.override','Override completion eligibility','execution_training','override','Override completion eligibility','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11210','execution_training.transfer','Approve transfers and extensions','execution_training','transfer','Approve transfers and extensions','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11211','execution_training.commercial','View training commercial terms','execution_training','commercial','View training commercial terms','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11212','execution_training.stipend_view','View private internship stipends','execution_training','stipend_view','View private internship stipends','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11213','execution_training.stipend_manage','Manage private internship stipend obligations','execution_training','stipend_manage','Manage private internship stipend obligations','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11214','execution_training.documents','Manage training evidence documents','execution_training','documents','Manage training evidence documents','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p11215','execution_training.work','Assign training execution work','execution_training','work','Assign training execution work','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3));
