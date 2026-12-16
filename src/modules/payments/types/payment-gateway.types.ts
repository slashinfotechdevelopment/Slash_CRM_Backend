export type GatewayProviderCode = 'NONE' | 'RAZORPAY';

export type CreateCheckoutOrderInput = {
  orderRef: string;
  amountPaise: number;
  currency: 'INR';
  receiptRef: string;
  customerName: string;
};

export type GatewayOrderResult = {
  provider: GatewayProviderCode;
  providerOrderId: string;
  checkoutPayload: Record<string, unknown>;
};

/**
 * Provider-neutral payment gateway boundary (Phase 13.2).
 * Future live Razorpay implementation must verify HMAC-SHA256 webhook & payment signatures server-side
 * before recording any live PaymentRecord settlement; never accept or store card PAN, CVV, UPI PIN or OTP.
 */
export interface PaymentGatewayAdapter {
  readonly provider: GatewayProviderCode;
  createOrder(input: CreateCheckoutOrderInput): Promise<GatewayOrderResult>;
  verifySignature(payload: { orderId: string; paymentId: string; signature: string }): boolean;
  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean;
}

export class DisabledGatewayAdapter implements PaymentGatewayAdapter {
  constructor(public readonly provider: GatewayProviderCode) {}

  async createOrder(): Promise<GatewayOrderResult> {
    throw new Error('Live payment gateway integration is disabled. Use Demo Simulation mode or manual payment recording.');
  }

  verifySignature(): boolean {
    return false;
  }

  verifyWebhookSignature(): boolean {
    return false;
  }
}

export const razorpayAdapterContract = {
  provider: 'RAZORPAY',
  envRequiredForFutureLiveActivation: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'],
  prohibitedFields: ['cardNumber', 'pan', 'cvv', 'cvc', 'expiry', 'upiPin', 'mpin', 'otp'],
  liveStatus: 'DISABLED_FAIL_CLOSED',
} as const;
