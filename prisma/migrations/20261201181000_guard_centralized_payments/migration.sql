-- Phase 13 Centralized Payments Database Guards, Immutability Triggers, and Permissions

INSERT INTO payment_mutex (id) VALUES (1);

ALTER TABLE payment_policy ADD CONSTRAINT payment_policy_singleton CHECK (id = 1 AND version >= 1);
INSERT INTO payment_policy (id, version, configuration) VALUES (
  1,
  1,
  JSON_OBJECT(
    'autoAllocateDefault', false,
    'approvalRules', JSON_ARRAY(),
    'operationalRestrictions', JSON_OBJECT(
      'projectCommencement', false,
      'courseEnrollment', false,
      'courseCommencement', false,
      'internshipCommencement', false,
      'requiredPercent', '0.00'
    ),
    'agingBuckets', JSON_ARRAY(30, 60, 90),
    'gateway', JSON_OBJECT(
      'provider', 'NONE',
      'liveEnabled', false,
      'simulationEnabled', false
    )
  )
);

ALTER TABLE payment_records ADD CONSTRAINT payment_records_balance_integrity CHECK (
  amount > 0 AND allocated_amount >= 0 AND unallocated_amount >= 0
  AND refunded_amount >= 0 AND reversed_amount >= 0 AND disputed_amount >= 0
  AND is_simulated = false
  AND (
    (status IN ('DRAFT','PENDING_VERIFICATION','PENDING_APPROVAL','APPROVED','PENDING_CLEARANCE','REJECTED','FAILED')
      AND allocated_amount = 0 AND unallocated_amount = 0 AND refunded_amount = 0 AND reversed_amount = 0)
    OR (status = 'CONFIRMED' AND allocated_amount + unallocated_amount + refunded_amount + reversed_amount = amount)
    OR (status IN ('REVERSED','BOUNCED') AND allocated_amount = 0 AND unallocated_amount = 0
      AND ((reversed_amount = 0 AND refunded_amount = 0) OR (refunded_amount + reversed_amount = amount)))
  )
);

ALTER TABLE payment_allocations ADD CONSTRAINT payment_allocations_positive CHECK (amount > 0);
ALTER TABLE payment_refunds ADD CONSTRAINT payment_refunds_positive CHECK (amount > 0);
ALTER TABLE payment_disputes ADD CONSTRAINT payment_disputes_positive CHECK (amount > 0);
ALTER TABLE payment_gateway_intents ADD CONSTRAINT payment_gateway_intents_simulated_only CHECK (amount > 0 AND mode = 'SIMULATED');
ALTER TABLE payment_gateway_attempts ADD CONSTRAINT payment_gateway_attempts_simulated CHECK (is_simulated = true);
ALTER TABLE payment_gateway_events ADD CONSTRAINT payment_gateway_events_simulated CHECK (is_simulated = true);
ALTER TABLE bank_statement_lines ADD CONSTRAINT bank_statement_lines_integrity CHECK (amount > 0 AND matched_amount >= 0 AND matched_amount <= amount);
ALTER TABLE bank_reconciliation_matches ADD CONSTRAINT bank_reconciliation_matches_integrity CHECK (matched_amount > 0 AND fee_amount >= 0);
ALTER TABLE stipend_disbursements ADD CONSTRAINT stipend_disbursements_positive CHECK (amount > 0);
ALTER TABLE receipt_shares ADD CONSTRAINT receipt_shares_dates CHECK (expires_at > created_at);
ALTER TABLE financial_periods ADD CONSTRAINT financial_periods_range CHECK (ends_on >= starts_on);

-- Immutability guards for Phase 13 payment records
CREATE TRIGGER payment_records_immutable BEFORE UPDATE ON payment_records FOR EACH ROW
BEGIN
  IF (OLD.confirmed_at IS NOT NULL OR OLD.status IN ('PENDING_CLEARANCE','CONFIRMED','REVERSED','BOUNCED')) AND (
    NEW.client_id <> OLD.client_id OR NEW.creator_id <> OLD.creator_id OR NEW.kind <> OLD.kind
    OR NEW.currency <> OLD.currency OR NEW.amount <> OLD.amount
    OR NOT (NEW.effective_date <=> OLD.effective_date) OR NOT (NEW.recorded_at <=> OLD.recorded_at)
    OR NEW.payment_method_id <> OLD.payment_method_id OR NEW.method_kind <> OLD.method_kind
    OR NOT (NEW.bank_account_id <=> OLD.bank_account_id) OR NOT (NEW.agreement_id <=> OLD.agreement_id)
    OR NOT (NEW.advance_request_id <=> OLD.advance_request_id)
    OR NEW.snapshot <> OLD.snapshot OR NEW.snapshot_hash <> OLD.snapshot_hash
    OR NOT (NEW.gst_advance_snapshot <=> OLD.gst_advance_snapshot)
    OR NEW.is_simulated <> OLD.is_simulated
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A confirmed payment snapshot is immutable';
  END IF;
END;

CREATE TRIGGER payment_records_no_delete BEFORE DELETE ON payment_records FOR EACH ROW
BEGIN
  IF OLD.confirmed_at IS NOT NULL OR OLD.status IN ('CONFIRMED','PENDING_CLEARANCE','REVERSED','BOUNCED') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Confirmed or finalized payment records cannot be deleted';
  END IF;
END;

-- Strictly append-only allocation history
CREATE TRIGGER payment_allocations_no_update BEFORE UPDATE ON payment_allocations FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment allocation history is immutable';
END;

CREATE TRIGGER payment_allocations_no_delete BEFORE DELETE ON payment_allocations FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment allocation events cannot be deleted';
END;

-- Immutable receipts and PDF bytes
CREATE TRIGGER payment_receipts_no_update BEFORE UPDATE ON payment_receipts FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'An issued payment receipt or voucher is immutable';
END;

CREATE TRIGGER payment_receipts_no_delete BEFORE DELETE ON payment_receipts FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'An issued payment receipt or voucher cannot be deleted';
END;

CREATE TRIGGER receipt_pdfs_integrity BEFORE UPDATE ON receipt_pdfs FOR EACH ROW
BEGIN
  IF OLD.layout <> NEW.layout OR OLD.state = 'READY' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A receipt PDF or its layout configuration is immutable';
  END IF;
END;

-- Forward-only normalization of Phase 12 single-statement triggers so future mysqldump restores remain clean
DROP TRIGGER IF EXISTS billing_agreement_immutable;
CREATE TRIGGER billing_agreement_immutable BEFORE UPDATE ON billing_agreements FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A commercial agreement snapshot is immutable';
END;

DROP TRIGGER IF EXISTS billing_claim_immutable;
CREATE TRIGGER billing_claim_immutable BEFORE UPDATE ON billing_claims FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Billing allocation history is immutable';
END;

DROP TRIGGER IF EXISTS billing_claim_no_delete;
CREATE TRIGGER billing_claim_no_delete BEFORE DELETE ON billing_claims FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Billing allocations can only be released through the invoice lifecycle';
END;

-- Phase 13 Permission Definitions (zero automatic grants; preserve existing Phase 1 payments.view/payments.approve rows)
INSERT IGNORE INTO permissions (id, code, name, module, action, description, status, created_at, updated_at) VALUES
  ('p13001','payments.view','View payments, advances and receipts','payments','view','View payments, advances and receipts','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13002','payments.record','Record manual payments and advances','payments','record','Record manual payments and advances','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13003','payments.verify','Verify payment evidence and cheque clearance','payments','verify','Verify payment evidence and cheque clearance','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13004','payments.approve','Approve pending payments, refunds and reversals','payments','approve','Approve pending payments, refunds and reversals','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13005','payments.confirm','Confirm payments, receipts, refunds and reversals','payments','confirm','Confirm payments, receipts, refunds and reversals','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13006','payments.allocate','Allocate and release customer payments','payments','allocate','Allocate and release customer payments','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13007','payments.refund','Initiate and disburse customer refunds','payments','refund','Initiate and disburse customer refunds','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13008','payments.reverse','Initiate payment reversals and disputes','payments','reverse','Initiate payment reversals and disputes','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13009','payments.reconcile','Import bank statements and reconcile transactions','payments','reconcile','Import bank statements and reconcile transactions','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13010','payments.disburse_stipend','Approve and disburse internship stipends','payments','disburse_stipend','Approve and disburse internship stipends','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13011','payments.periods','Manage, close and reopen financial periods','payments','periods','Manage, close and reopen financial periods','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13012','payments.reports','View collection, aging and statement reports','payments','reports','View collection, aging and statement reports','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13013','payments.export','Export payment and reconciliation reports','payments','export','Export payment and reconciliation reports','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13014','payments.remind','Prepare customer payment reminders','payments','remind','Prepare customer payment reminders','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13015','payments.configure','Configure payment rules, restrictions and gateway','payments','configure','Configure payment rules, restrictions and gateway','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3)),
  ('p13016','payments.override_restriction','Override operational payment restrictions','payments','override_restriction','Override operational payment restrictions','ACTIVE',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3));
