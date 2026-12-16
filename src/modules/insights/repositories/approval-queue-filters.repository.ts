export const approvalQueueLabels = [
  'Eligible Leave approvals', 'Eligible Work Log reviews', 'Eligible Quotation approvals',
  'Pending independent Billing reviews', 'Attendance correction approvals', 'Overtime approvals', 'WFH approvals',
  'Refund approvals', 'Reversal approvals', 'Stipend disbursement approvals', 'Payment verifications',
  'Payment approvals', 'Change Order approvals',
];

export const approvalQueueKey = (label: string) => label.toUpperCase().replaceAll(' ', '_');
