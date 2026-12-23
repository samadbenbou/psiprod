// @ts-check
/**
 * Optional e-mail notification for new contact messages.
 * Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (and optionally SMTP_FROM) in Vercel, e.g. the
 * Hostinger mailbox: smtp.hostinger.com, port 465. Without them, messages are only in the admin inbox.
 */
import nodemailer from 'nodemailer';

export const mailConfigured = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

/**
 * @param {{ to: string, subject: string, text: string, replyTo?: string, cc?: string, html?: string, from?: string, messageId?: string, headers?: Record<string, string>,
 *   attachments?: Array<{ filename: string, content: Buffer, contentType?: string }> }} msg
 */
export async function sendMail(msg) {
  if (!mailConfigured()) return;
  const port = Number(process.env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  const from = process.env.SMTP_FROM || `PSIPROD Website <${process.env.SMTP_USER}>`;
  await transport.sendMail({
    from: msg.from || from,
    to: msg.to,
    cc: msg.cc || undefined,
    subject: msg.subject,
    text: msg.text,
    html: msg.html || undefined,
    replyTo: msg.replyTo,
    messageId: msg.messageId,
    headers: msg.headers,
    attachments: msg.attachments,
  });
}
