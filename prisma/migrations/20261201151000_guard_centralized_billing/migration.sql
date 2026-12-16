-- AddForeignKey
ALTER TABLE `organization_document_numbers` ADD CONSTRAINT `organization_document_numbers_document_type_fkey` FOREIGN KEY (`document_type`) REFERENCES `organization_document_numbering`(`document_type`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `billing_agreements` ADD CONSTRAINT `billing_agreements_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_agreements` ADD CONSTRAINT `billing_agreements_creator_id_fkey` FOREIGN KEY (`creator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_agreements` ADD CONSTRAINT `billing_agreements_acceptance_id_fkey` FOREIGN KEY (`acceptance_id`) REFERENCES `quotation_acceptances`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_agreements` ADD CONSTRAINT `billing_agreements_deal_id_fkey` FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_agreements` ADD CONSTRAINT `billing_agreements_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_agreements` ADD CONSTRAINT `billing_agreements_enrollment_id_fkey` FOREIGN KEY (`enrollment_id`) REFERENCES `training_enrollments`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_agreements` ADD CONSTRAINT `billing_agreements_change_id_fkey` FOREIGN KEY (`change_id`) REFERENCES `change_order_acceptances`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_agreement_lines` ADD CONSTRAINT `billing_agreement_lines_agreement_id_fkey` FOREIGN KEY (`agreement_id`) REFERENCES `billing_agreements`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_invoices` ADD CONSTRAINT `billing_invoices_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_invoices` ADD CONSTRAINT `billing_invoices_creator_id_fkey` FOREIGN KEY (`creator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_invoices` ADD CONSTRAINT `billing_invoices_original_id_fkey` FOREIGN KEY (`original_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_claims` ADD CONSTRAINT `billing_claims_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_claims` ADD CONSTRAINT `billing_claims_line_id_fkey` FOREIGN KEY (`line_id`) REFERENCES `billing_agreement_lines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_reviews` ADD CONSTRAINT `billing_reviews_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_reviews` ADD CONSTRAINT `billing_reviews_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_schedules` ADD CONSTRAINT `billing_schedules_agreement_id_fkey` FOREIGN KEY (`agreement_id`) REFERENCES `billing_agreements`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_schedules` ADD CONSTRAINT `billing_schedules_creator_id_fkey` FOREIGN KEY (`creator_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_occurrences` ADD CONSTRAINT `billing_occurrences_schedule_id_fkey` FOREIGN KEY (`schedule_id`) REFERENCES `billing_schedules`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_occurrences` ADD CONSTRAINT `billing_occurrences_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_pdfs` ADD CONSTRAINT `billing_pdfs_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_shares` ADD CONSTRAINT `billing_shares_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_shares` ADD CONSTRAINT `billing_shares_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_work_approvals` ADD CONSTRAINT `billing_work_approvals_work_log_id_fkey` FOREIGN KEY (`work_log_id`) REFERENCES `work_logs`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_work_approvals` ADD CONSTRAINT `billing_work_approvals_line_id_fkey` FOREIGN KEY (`line_id`) REFERENCES `billing_agreement_lines`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_work_approvals` ADD CONSTRAINT `billing_work_approvals_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_work_uses` ADD CONSTRAINT `billing_work_uses_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `billing_invoices`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `billing_work_uses` ADD CONSTRAINT `billing_work_uses_approval_id_fkey` FOREIGN KEY (`approval_id`) REFERENCES `billing_work_approvals`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


CREATE TABLE billing_policy (
    id INT NOT NULL PRIMARY KEY,
    version INT NOT NULL,
    configuration JSON NOT NULL,
    CONSTRAINT billing_policy_singleton CHECK (id = 1 AND version >= 1)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
INSERT INTO billing_policy (id, version, configuration) VALUES
  (1, 1, JSON_OBJECT('eInvoice','UNASSESSED','eligibilityEvidence','','rounding','PAISE','rules',JSON_ARRAY()));
INSERT INTO billing_mutex (id) VALUES (1);

ALTER TABLE billing_agreement_lines ADD CONSTRAINT billing_agreement_line_integrity
    CHECK (total >= 0 AND reserved >= 0 AND billed >= 0 AND reduction >= 0 AND reserved + billed + reduction <= total);
ALTER TABLE billing_claims ADD CONSTRAINT billing_positive_claim CHECK (total > 0);
ALTER TABLE billing_invoices ADD CONSTRAINT billing_issued_number
    CHECK ((status NOT IN ('ISSUED','CANCELLED') AND number IS NULL AND issued_at IS NULL)
      OR (status IN ('ISSUED','CANCELLED') AND number IS NOT NULL AND issued_at IS NOT NULL));
ALTER TABLE billing_invoices ADD CONSTRAINT billing_original_reference
    CHECK ((kind IN ('CREDIT_NOTE','DEBIT_NOTE') AND original_id IS NOT NULL)
      OR (kind NOT IN ('CREDIT_NOTE','DEBIT_NOTE') AND original_id IS NULL));
ALTER TABLE billing_invoices ADD CONSTRAINT billing_irn_acknowledgement
    CHECK (irn IS NULL OR acknowledgement IS NOT NULL);

CREATE TRIGGER billing_agreement_immutable BEFORE UPDATE ON billing_agreements FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A commercial agreement snapshot is immutable';

CREATE TRIGGER billing_line_provenance_immutable BEFORE UPDATE ON billing_agreement_lines FOR EACH ROW
BEGIN
  IF NEW.agreement_id <> OLD.agreement_id OR NEW.line_key <> OLD.line_key OR NEW.total <> OLD.total OR NEW.snapshot <> OLD.snapshot THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A commercial line snapshot is immutable';
  END IF;
END;

CREATE TRIGGER billing_issued_immutable BEFORE UPDATE ON billing_invoices FOR EACH ROW
BEGIN
  IF OLD.issued_at IS NOT NULL AND (
    NEW.client_id <> OLD.client_id OR NEW.creator_id <> OLD.creator_id OR NEW.kind <> OLD.kind
    OR NEW.method <> OLD.method OR NOT (NEW.number <=> OLD.number) OR NOT (NEW.issued_at <=> OLD.issued_at)
    OR NOT (NEW.due_on <=> OLD.due_on) OR NOT (NEW.original_id <=> OLD.original_id)
    OR NEW.financial <> OLD.financial OR NEW.financial_hash <> OLD.financial_hash
    OR NOT (NEW.approved_hash <=> OLD.approved_hash) OR NEW.operation_key <> OLD.operation_key
    OR NEW.request_hash <> OLD.request_hash OR NOT (NEW.created_at <=> OLD.created_at)
    OR (NEW.status <> OLD.status AND NOT (OLD.status = 'ISSUED' AND NEW.status = 'CANCELLED'
      AND OLD.kind IN ('ADVANCE_REQUEST','PROFORMA_INVOICE')))
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'An issued financial document is immutable';
  END IF;
END;

CREATE TRIGGER billing_issued_no_delete BEFORE DELETE ON billing_invoices FOR EACH ROW
BEGIN
  IF OLD.issued_at IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'An issued financial document cannot be deleted';
  END IF;
END;

CREATE TRIGGER billing_pdf_integrity BEFORE UPDATE ON billing_pdfs FOR EACH ROW
BEGIN
  IF OLD.layout <> NEW.layout OR OLD.state = 'READY' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A billing PDF or its configuration is immutable';
  END IF;
END;

CREATE TRIGGER billing_quote_deal_guard BEFORE INSERT ON quotation_acceptances FOR EACH ROW
BEGIN
  IF NEW.deal_id IS NOT NULL AND EXISTS (SELECT 1 FROM billing_agreements WHERE deal_id = NEW.deal_id AND source = 'DEAL') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Deal revenue is already registered for billing';
  END IF;
END;

INSERT INTO permissions (id, code, name, module, action, description, status, created_at, updated_at) VALUES
  ('p12001','billing.view','View billing agreements and documents','billing','view','View billing agreements and documents','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12002','billing.create','Create billable agreements and drafts','billing','create','Create billable agreements and drafts','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12003','billing.edit','Revise, submit or withdraw invoice drafts','billing','edit','Revise, submit or withdraw invoice drafts','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12004','billing.approve','Approve billing financial snapshots','billing','approve','Approve billing financial snapshots','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12005','billing.issue','Issue approved billing documents','billing','issue','Issue approved billing documents','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12006','billing.cancel','Cancel eligible documents','billing','cancel','Cancel eligible documents','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12007','billing.adjust','Create financial adjustments','billing','adjust','Create financial adjustments','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12008','billing.schedules','Manage billing schedules','billing','schedules','Manage billing schedules','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12009','billing.approve_hours','Approve customer-billable hours','billing','approve_hours','Approve customer-billable hours','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12010','billing.reports','View billing reports','billing','reports','View billing reports','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12011','billing.export','Export scoped billing reports','billing','export','Export scoped billing reports','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12012','billing.share','Manage customer links and sharing','billing','share','Manage customer links and sharing','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12013','billing.approval_rules','Configure billing rules and GST eligibility','billing','approval_rules','Configure billing rules and GST eligibility','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p12014','billing.download','Download billing PDFs','billing','download','Download billing PDFs','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3));


ALTER TABLE billing_work_approvals ADD CONSTRAINT billing_work_approval_integrity
  CHECK ((classification = 'NON_BILLABLE' AND seconds = 0 AND line_id IS NULL)
      OR (classification = 'BILLABLE' AND seconds > 0 AND line_id IS NOT NULL));
ALTER TABLE billing_work_uses ADD CONSTRAINT billing_work_positive_seconds CHECK (seconds > 0);
ALTER TABLE billing_shares ADD CONSTRAINT billing_share_dates CHECK (expires_at > created_at);

CREATE TRIGGER billing_claim_immutable BEFORE UPDATE ON billing_claims FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Billing allocation history is immutable';

CREATE TRIGGER billing_claim_no_delete BEFORE DELETE ON billing_claims FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Billing allocations can only be released through the invoice lifecycle';

CREATE TRIGGER billing_work_correction_guard BEFORE INSERT ON work_logs FOR EACH ROW
BEGIN
  IF NEW.correction_of_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM billing_work_approvals a JOIN billing_work_uses u ON u.approval_id = a.id
    JOIN billing_invoices i ON i.id = u.invoice_id
    WHERE a.work_log_id = NEW.correction_of_id AND i.status IN ('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED','ISSUED')
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Release reservations and reconcile issued billing before correction';
  END IF;
END;
