DROP TRIGGER billing_work_correction_guard;

CREATE TRIGGER billing_work_correction_guard BEFORE INSERT ON work_logs FOR EACH ROW
BEGIN
  IF NEW.correction_of_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM billing_work_approvals a
    JOIN billing_work_uses u ON u.approval_id = a.id
    JOIN billing_invoices i ON i.id = u.invoice_id
    WHERE a.work_log_id = NEW.correction_of_id AND (
      i.status IN ('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED')
      OR (i.status = 'ISSUED' AND EXISTS (
        SELECT 1 FROM billing_claims original
        WHERE original.invoice_id = i.id AND original.total > COALESCE((
          SELECT SUM(credit.total) FROM billing_claims credit
          JOIN billing_invoices note ON note.id = credit.invoice_id
          WHERE note.original_id = i.id AND note.kind = 'CREDIT_NOTE' AND note.status = 'ISSUED'
            AND JSON_UNQUOTE(JSON_EXTRACT(credit.snapshot, '$.mode')) = 'CORRECTION_REBILL'
            AND credit.line_id = original.line_id
        ), 0)
      ))
    )
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Release draft reservations and fully reconcile issued billing before correction';
  END IF;
END;
