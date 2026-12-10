import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

export interface EmailSendResult {
  sent: boolean;
  provider: 'smtp' | 'disabled';
  error?: string;
}

let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter | null {
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    return null;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
  }
  return transporter;
}

export async function sendEmail(options: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<EmailSendResult> {
  const mailer = getTransporter();
  if (!mailer) {
    return { sent: false, provider: 'disabled' };
  }

  try {
    await mailer.sendMail({
      from: env.emailFrom,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });
    return { sent: true, provider: 'smtp' };
  } catch (err) {
    return {
      sent: false,
      provider: 'smtp',
      error: err instanceof Error ? err.message : 'SMTP delivery failed',
    };
  }
}
