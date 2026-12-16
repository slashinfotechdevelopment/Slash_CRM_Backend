import { OtpPurpose } from '../../../generated/prisma/enums';

export function otpEmail(otp: string, purpose: OtpPurpose, expiryMinutes: number) {
  const isVerification = purpose === OtpPurpose.EMAIL_VERIFICATION;
  const subject = isVerification
    ? 'Slash Infotech CRM — Verify Your Email'
    : 'Slash Infotech CRM — Login Verification Code';

  const purposeTitle = isVerification
    ? 'Email Verification'
    : 'Secure CRM Login';

  const actionText = isVerification
    ? 'complete your email verification'
    : 'sign in to your Slash Infotech CRM account';

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f7f6; margin: 0; padding: 20px; color: #333333; }
        .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08); }
        .header { background: #0f172a; padding: 24px; text-align: center; }
        .header h1 { color: #ffffff; margin: 0; font-size: 20px; font-weight: 600; letter-spacing: 0.5px; }
        .content { padding: 32px 28px; }
        .code-box { background: #f8fafc; border: 2px dashed #cbd5e1; border-radius: 8px; text-align: center; padding: 20px; margin: 24px 0; }
        .otp-code { font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #0284c7; font-family: 'Courier New', Courier, monospace; }
        .info-text { font-size: 14px; line-height: 1.6; color: #475569; }
        .warning-text { font-size: 13px; line-height: 1.5; color: #b91c1c; margin-top: 20px; padding: 12px; background: #fef2f2; border-radius: 6px; }
        .footer { padding: 20px 28px; background: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center; font-size: 12px; color: #94a3b8; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Slash Infotech CRM</h1>
        </div>
        <div class="content">
          <h2 style="font-size: 18px; margin-top: 0; color: #1e293b;">${purposeTitle}</h2>
          <p class="info-text">
            Use the single-use code below to ${actionText}. This code is valid for <strong>${expiryMinutes} minutes</strong>.
          </p>
          <div class="code-box">
            <span class="otp-code">${otp}</span>
          </div>
          <p class="info-text">
            If you did not request this verification code, please ignore this email or notify your system administrator immediately.
          </p>
          <div class="warning-text">
            <strong>Security reminder:</strong> Slash Infotech staff will never ask for your verification code. Never share this code with anyone.
          </div>
        </div>
        <div class="footer">
          &copy; ${new Date().getFullYear()} Slash Infotech. All rights reserved.
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `Slash Infotech CRM\n\nYour ${purposeTitle} code is: ${otp}\n\nThis code will expire in ${expiryMinutes} minutes. If you did not request this, please disregard this message.`;
  return { subject, html, text };
}
