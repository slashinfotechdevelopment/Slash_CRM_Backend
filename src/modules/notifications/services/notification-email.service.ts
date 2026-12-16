import { Injectable } from '@nestjs/common';
import { EmailService } from '../../../common/email/email.service';

export type ChannelOutcome = 'SMTP_ACCEPTED' | 'RETRYABLE' | 'FAILED' | 'UNCERTAIN';
export type ChannelEnvelope = { address: string; subject: string; content: string };
export interface ExternalNotificationChannel {
  available(): boolean;
  deliver(envelope: ChannelEnvelope): Promise<ChannelOutcome>;
}

@Injectable()
export class NotificationEmailService implements ExternalNotificationChannel {
  constructor(private readonly email: EmailService) {}
  available() { return this.email.notificationAvailable(); }
  async deliver(envelope: ChannelEnvelope): Promise<ChannelOutcome> {
    const result = await this.email.sendNotification(envelope.address, envelope.subject, envelope.content);
    if (result === 'ACCEPTED') return 'SMTP_ACCEPTED';
    return result === 'REJECTED' ? 'FAILED' : result;
  }
}
