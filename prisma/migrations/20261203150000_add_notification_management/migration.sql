-- CreateTable
CREATE TABLE `notification_events` (
    `id` VARCHAR(64) NOT NULL,
    `kind` VARCHAR(64) NOT NULL,
    `module` VARCHAR(24) NOT NULL,
    `record_id` VARCHAR(30) NOT NULL,
    `source_id` VARCHAR(30) NULL,
    `context` JSON NULL,
    `occurred_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `processed_at` DATETIME(3) NULL,

    INDEX `notification_events_processed_at_occurred_at_id_idx`(`processed_at`, `occurred_at`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_policy` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `processing_enabled` BOOLEAN NOT NULL DEFAULT false,
    `email_enabled` BOOLEAN NOT NULL DEFAULT false,
    `in_app_enabled` BOOLEAN NOT NULL DEFAULT true,
    `retention_enabled` BOOLEAN NOT NULL DEFAULT false,
    `retention_days` INTEGER NOT NULL DEFAULT 90,
    `max_attempts` INTEGER NOT NULL DEFAULT 3,
    `poll_seconds` INTEGER NOT NULL DEFAULT 30,
    `active_from` DATETIME(3) NULL,
    `support_cursor_at` DATETIME(3) NULL,
    `support_cursor_id` VARCHAR(30) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_rules` (
    `id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `event_type` VARCHAR(64) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT false,
    `mandatory` BOOLEAN NOT NULL DEFAULT false,
    `channels` JSON NOT NULL,
    `recipients` JSON NOT NULL,
    `conditions` JSON NOT NULL,
    `template_ids` JSON NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notification_rules_event_type_active_mandatory_id_idx`(`event_type`, `active`, `mandatory`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_templates` (
    `id` VARCHAR(30) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `event_type` VARCHAR(64) NOT NULL,
    `channel` ENUM('IN_APP', 'EMAIL') NOT NULL,
    `subject` VARCHAR(180) NOT NULL,
    `message` TEXT NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `notification_templates_event_type_channel_active_idx`(`event_type`, `channel`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_config_revisions` (
    `entity_kind` VARCHAR(24) NOT NULL,
    `entity_id` VARCHAR(30) NOT NULL,
    `version` INTEGER NOT NULL,
    `configuration` JSON NOT NULL,
    `actor_id` VARCHAR(30) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`entity_kind`, `entity_id`, `version`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_reminders` (
    `id` VARCHAR(30) NOT NULL,
    `event_type` VARCHAR(64) NOT NULL,
    `mode` VARCHAR(12) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT false,
    `offset_minutes` INTEGER NOT NULL,
    `interval_minutes` INTEGER NOT NULL,
    `maximum` INTEGER NOT NULL DEFAULT 1,
    `last_scan_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `notification_reminders_active_event_type_idx`(`active`, `event_type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_preferences` (
    `user_id` VARCHAR(30) NOT NULL,
    `module` VARCHAR(24) NOT NULL,
    `channel` ENUM('IN_APP', 'EMAIL') NOT NULL,
    `enabled` BOOLEAN NOT NULL,

    PRIMARY KEY (`user_id`, `module`, `channel`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_deliveries` (
    `id` VARCHAR(30) NOT NULL,
    `dedup_key` CHAR(64) NOT NULL,
    `event_id` VARCHAR(80) NOT NULL,
    `event_type` VARCHAR(64) NOT NULL,
    `module` VARCHAR(24) NOT NULL,
    `record_id` VARCHAR(30) NOT NULL,
    `source_id` VARCHAR(30) NULL,
    `event_at` DATETIME(3) NOT NULL,
    `context` JSON NULL,
    `rule_id` VARCHAR(30) NOT NULL,
    `rule_version` INTEGER NOT NULL,
    `template_id` VARCHAR(30) NULL,
    `template_version` INTEGER NULL,
    `recipient_id` VARCHAR(30) NOT NULL,
    `recipient_kind` ENUM('USER', 'CONTACT', 'PARTICIPANT') NOT NULL,
    `channel` ENUM('IN_APP', 'EMAIL') NOT NULL,
    `mandatory` BOOLEAN NOT NULL,
    `state` ENUM('PENDING', 'SCHEDULED', 'PROCESSING', 'IN_APP_AVAILABLE', 'SMTP_ACCEPTED', 'FAILED', 'RETRY_SCHEDULED', 'SUPPRESSED', 'CANCELLED', 'UNCERTAIN') NOT NULL DEFAULT 'PENDING',
    `due_at` DATETIME(3) NOT NULL,
    `lease_token` CHAR(36) NULL,
    `lease_until` DATETIME(3) NULL,
    `in_flight` BOOLEAN NOT NULL DEFAULT false,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `retry_count` INTEGER NOT NULL DEFAULT 0,
    `last_attempt_at` DATETIME(3) NULL,
    `finished_at` DATETIME(3) NULL,
    `failure_reason` VARCHAR(80) NULL,
    `title` VARCHAR(180) NULL,
    `message` TEXT NULL,
    `read_at` DATETIME(3) NULL,
    `archived_at` DATETIME(3) NULL,
    `purged_at` DATETIME(3) NULL,

    UNIQUE INDEX `notification_deliveries_dedup_key_key`(`dedup_key`),
    INDEX `notification_deliveries_state_due_at_id_idx`(`state`, `due_at`, `id`),
    INDEX `notification_deliveries_state_lease_until_id_idx`(`state`, `lease_until`, `id`),
    INDEX `notification_deliveries_recipient_id_recipient_kind_channel__idx`(`recipient_id`, `recipient_kind`, `channel`, `state`, `archived_at`, `event_at`),
    INDEX `notification_deliveries_purged_at_state_finished_at_idx`(`purged_at`, `state`, `finished_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_attempts` (
    `delivery_id` VARCHAR(30) NOT NULL,
    `number` INTEGER NOT NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `finished_at` DATETIME(3) NULL,
    `outcome` VARCHAR(24) NOT NULL,
    `reason` VARCHAR(80) NULL,
    `actor_id` VARCHAR(30) NULL,
    `operator_reason` VARCHAR(300) NULL,

    PRIMARY KEY (`delivery_id`, `number`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `notification_attempts` ADD CONSTRAINT `notification_attempts_delivery_id_fkey` FOREIGN KEY (`delivery_id`) REFERENCES `notification_deliveries`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TRIGGER notify_leads_insert AFTER INSERT ON `leads` FOR EACH ROW
BEGIN
  IF TRUE THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'leads.created','leads',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF NEW.assigned_to_id IS NOT NULL THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'leads.assigned','leads',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_leads_update AFTER UPDATE ON `leads` FOR EACH ROW
BEGIN
  IF OLD.assigned_to_id IS NULL AND NEW.assigned_to_id IS NOT NULL THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'leads.assigned','leads',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.assigned_to_id IS NOT NULL AND NEW.assigned_to_id IS NOT NULL AND OLD.assigned_to_id <> NEW.assigned_to_id THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'leads.reassigned','leads',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_deals_update AFTER UPDATE ON `deals` FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status AND NEW.status = 'CONFIRMED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'deals.confirmed','deals',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.status <> NEW.status AND NEW.status = 'COMPLETED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'deals.completed','deals',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.status <> NEW.status AND NEW.status = 'CANCELLED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'deals.cancelled','deals',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_tasks_insert AFTER INSERT ON `tasks` FOR EACH ROW
BEGIN
  IF NEW.assignee_id IS NOT NULL THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'tasks.assigned','tasks',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_tasks_update AFTER UPDATE ON `tasks` FOR EACH ROW
BEGIN
  IF NEW.assignee_id IS NOT NULL AND NOT (OLD.assignee_id <=> NEW.assignee_id) THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'tasks.assigned','tasks',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.status <> NEW.status AND NEW.status='COMPLETED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'tasks.completed','tasks',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_work_logs_update AFTER UPDATE ON `work_logs` FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status AND NEW.status = 'SUBMITTED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'work_logs.submitted','work_logs',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.status <> NEW.status AND NEW.status = 'APPROVED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'work_logs.approved','work_logs',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.status <> NEW.status AND NEW.status = 'REJECTED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'work_logs.rejected','work_logs',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_work_logs_insert AFTER INSERT ON `work_logs` FOR EACH ROW
BEGIN
  IF NEW.correction_of_id IS NOT NULL THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'work_logs.correction_requested','work_logs',NEW.correction_of_id,NEW.id,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_attendance_correction_requests_update AFTER UPDATE ON `attendance_correction_requests` FOR EACH ROW
BEGIN
  IF OLD.status<>NEW.status THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'attendance.correction_status','attendance',NEW.attendance_record_id,NEW.id,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_leave_requests_insert AFTER INSERT ON `leave_requests` FOR EACH ROW
BEGIN
  IF NEW.status='PENDING' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'leave.requested','leave',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_leave_requests_update AFTER UPDATE ON `leave_requests` FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status AND NEW.status = 'APPROVED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'leave.approved','leave',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.status <> NEW.status AND NEW.status = 'REJECTED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'leave.rejected','leave',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.status <> NEW.status AND NEW.status = 'CANCELLED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'leave.cancelled','leave',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_projects_insert AFTER INSERT ON `projects` FOR EACH ROW
BEGIN
  IF TRUE THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'projects.assigned','projects',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_projects_update AFTER UPDATE ON `projects` FOR EACH ROW
BEGIN
  IF NOT (OLD.responsible_id <=> NEW.responsible_id) OR OLD.manager_id<>NEW.manager_id THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'projects.assigned','projects',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.status<>NEW.status THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'projects.status_changed','projects',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_project_members_insert AFTER INSERT ON `project_members` FOR EACH ROW
BEGIN
  IF NEW.ended_at IS NULL THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'projects.assigned','projects',NEW.project_id,NEW.id,NULL,UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_training_placements_insert AFTER INSERT ON `training_placements` FOR EACH ROW
BEGIN
  IF NEW.active_slot=1 THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'training.enrolled','training',NEW.batch_id,NEW.enrollment_id,NULL,UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_training_enrollments_update AFTER UPDATE ON `training_enrollments` FOR EACH ROW
BEGIN
  IF OLD.completed_on IS NULL AND NEW.completed_on IS NOT NULL THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'training.completed','training',NEW.id,NULL,NULL,UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_quotation_revisions_update AFTER UPDATE ON `quotation_revisions` FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status AND NEW.status = 'PENDING_APPROVAL' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'quotations.approval_required','quotations',NEW.quotation_id,NEW.id,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.status <> NEW.status AND NEW.status = 'APPROVED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'quotations.approved','quotations',NEW.quotation_id,NEW.id,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.status <> NEW.status AND NEW.status = 'APPROVAL_REJECTED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'quotations.rejected','quotations',NEW.quotation_id,NEW.id,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_quotation_acceptances_insert AFTER INSERT ON `quotation_acceptances` FOR EACH ROW
BEGIN
  IF TRUE THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'quotations.accepted','quotations',NEW.quotation_id,NEW.revision_id,NULL,UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_billing_agreements_insert AFTER INSERT ON `billing_agreements` FOR EACH ROW
BEGIN
  IF TRUE THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'agreements.registered','agreements',NEW.id,NULL,NULL,UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_billing_invoices_update AFTER UPDATE ON `billing_invoices` FOR EACH ROW
BEGIN
  IF OLD.status<>NEW.status AND NEW.status='PENDING_APPROVAL' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'billing.approval_required','billing',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF OLD.issued_at IS NULL AND NEW.issued_at IS NOT NULL THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'billing.invoice_issued','billing',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_payment_records_update AFTER UPDATE ON `payment_records` FOR EACH ROW
BEGIN
  IF NEW.is_simulated=0 AND NEW.status='PENDING_VERIFICATION' AND OLD.status<>NEW.status THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'payments.verification_required','payments',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF NEW.is_simulated=0 AND OLD.approved_at IS NULL AND NEW.approved_at IS NOT NULL THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'payments.approved','payments',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
  IF NEW.method_kind='CHEQUE' AND OLD.status<>NEW.status AND NEW.status='BOUNCED' THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'payments.cheque_bounced','payments',NEW.id,NULL,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_payment_receipts_insert AFTER INSERT ON `payment_receipts` FOR EACH ROW
BEGIN
  IF NEW.payment_id IS NOT NULL THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'payments.receipt_generated','payments',NEW.payment_id,NEW.id,NULL,UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_payment_refunds_insert AFTER INSERT ON `payment_refunds` FOR EACH ROW
BEGIN
  IF TRUE THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'payments.refund_status','payments',NEW.payment_id,NEW.id,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

CREATE TRIGGER notify_payment_refunds_update AFTER UPDATE ON `payment_refunds` FOR EACH ROW
BEGIN
  IF OLD.status<>NEW.status THEN
    INSERT INTO notification_events (id,kind,module,record_id,source_id,context,occurred_at)
    VALUES (REPLACE(UUID(),'-',''),'payments.refund_status','payments',NEW.payment_id,NEW.id,JSON_OBJECT('status',NEW.status),UTC_TIMESTAMP(3));
  END IF;
END;

INSERT INTO notification_policy (id) VALUES (1);

INSERT INTO permissions (id, code, name, module, action, description, status, created_at, updated_at) VALUES
  ('p15001','notification_center.view','View own notifications','notification_center','view','View own notifications','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p15002','notification_center.preferences','Manage own notification preferences','notification_center','preferences','Manage own notification preferences','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p15003','notification_center.admin','View notification administration','notification_center','admin','View notification administration','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p15004','notification_center.rules','Manage notification rules','notification_center','rules','Manage notification rules','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p15005','notification_center.templates','Manage notification templates','notification_center','templates','Manage notification templates','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p15006','notification_center.reminders','Manage notification reminders','notification_center','reminders','Manage notification reminders','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p15007','notification_center.channels','Manage notification channels and activation','notification_center','channels','Manage notification channels and activation','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p15008','notification_center.history','View scoped notification delivery history','notification_center','history','View scoped notification delivery history','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p15009','notification_center.retry','Retry scoped notification deliveries','notification_center','retry','Retry scoped notification deliveries','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p15010','notification_center.retention','Manage notification retention','notification_center','retention','Manage notification retention','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3));
