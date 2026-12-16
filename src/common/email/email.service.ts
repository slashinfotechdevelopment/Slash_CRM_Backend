
import {
  Injectable,
  Logger,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transporter: Transporter | null = null;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('SMTP_HOST');
    const port = Number(this.configService.get<string | number>('SMTP_PORT', 465));
    const tls = this.configService.get<string | boolean>('SMTP_SECURE', true);
    const secure = tls !== false && tls !== 'false';
    const user = this.configService.get<string>('SMTP_USER');
    const password = this.configService.get<string>('SMTP_PASSWORD');

    if (host && user && password) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: {
          user,
          pass: password,
        },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 20000,
      });
    } else {
      this.logger.warn(
        'SMTP credentials not fully configured. Outgoing email dispatch will be unavailable unless SMTP environment variables are set.',
      );
    }
  }

  async verifyConnection(): Promise<boolean> {
    if (!this.transporter) {
      this.logger.warn('SMTP connection verify skipped: SMTP transporter is not configured.');
      return false;
    }
    try {
      await this.transporter.verify();
      this.logger.log('SMTP connection verified successfully.');
      return true;
    } catch {
      this.logger.error('SMTP connection verification failed.');
      throw new InternalServerErrorException(
        'Email service is currently unavailable.',
      );
    }
  }

  notificationAvailable() { return this.transporter !== null; }

  async sendNotification(to: string, subject: string, text: string): Promise<'ACCEPTED' | 'RETRYABLE' | 'REJECTED' | 'UNCERTAIN'> {
    if (!this.transporter) return 'RETRYABLE';
    if (/[^\x20-\x7e]/.test(to) || !/^[^\s<>;,]+@[^\s<>;,]+\.[^\s<>;,]+$/.test(to) || /[\r\n]/.test(subject)) return 'REJECTED';
    const from = {
      name: this.configService.get<string>('SMTP_FROM_NAME', 'Slash Infotech CRM'),
      address: this.configService.get<string>('SMTP_FROM_EMAIL') || 'noreply@slashinfotech.com',
    };
    try {
      const result = await this.transporter.sendMail({ from, to, subject, text, disableFileAccess: true, disableUrlAccess: true });
      if (result.accepted?.length === 1 && !result.rejected?.length) return 'ACCEPTED';
      return !result.accepted?.length && result.rejected?.length ? 'REJECTED' : 'UNCERTAIN';
    } catch (error) {
      const detail = error as { responseCode?: number; code?: string; command?: string };
      const code = detail?.responseCode;
      if (typeof code === 'number' && code >= 400 && code < 500) return 'RETRYABLE';
      if (typeof code === 'number' && code >= 500 && code < 600) return 'REJECTED';
      if (detail?.command === 'CONN' || ['EDNS', 'ECONNECTION', 'EAUTH'].includes(detail?.code ?? '')) return 'RETRYABLE';
      return 'UNCERTAIN';
    }
  }


  async sendEmail(
    to: string,
    subject: string,
    html: string,
    text?: string,
    options?: { privateDelivery?: boolean; attachments?: { filename: string; content: Buffer; contentType: string }[] },
  ): Promise<void> {
    if (!this.transporter) {
      this.logger.error('Attempted to send email, but SMTP transporter is not configured.');
      throw new InternalServerErrorException(
        'Email service is not configured on this server.',
      );
    }

    const fromName =
      this.configService.get<string>(
        'SMTP_FROM_NAME',
        'Slash Infotech CRM',
      );

    const fromEmail =
      this.configService.get<string>('SMTP_FROM_EMAIL') || 'noreply@slashinfotech.com';

    try {
      const delivery = await this.transporter.sendMail({
        from: {
          name: fromName,
          address: fromEmail,
        },
        to,
        subject,
        html,
        text,
        attachments: options?.attachments,
      });
      if (options?.privateDelivery && (!delivery.accepted?.length || delivery.rejected?.length))
        throw new Error('SMTP did not accept the private message.');

      this.logger.log('Email accepted by SMTP.');
    } catch {
      this.logger.error('Email delivery failed.');

      throw new InternalServerErrorException(
        'Unable to send email. Please try again later.',
      );
    }
  }
}
