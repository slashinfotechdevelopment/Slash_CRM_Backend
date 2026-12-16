export const publicPaymentsRoutes = {
  prefix: "public/documents/billing",
  viewReceiptPath: "receipt/view",
  downloadReceiptPath: "receipt/pdf",
  viewCheckoutPath: "checkout/view",
  simulateAttemptPath: "checkout/simulate",
} as const;
