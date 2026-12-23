import type { AppSettingsMap, CanteenSupabaseClient } from '@gla-canteen/shared';
import nodemailer, { type Transporter } from 'nodemailer';

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface SendEmailInput {
  to: string[];
  subject: string;
  text: string;
  attachments?: EmailAttachment[];
}

export interface SmtpResolvedConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

export interface EmailSender {
  send(config: SmtpResolvedConfig, message: SendEmailInput): Promise<{ messageId: string }>;
}

export function createNodemailerEmailSender(
  createTransportImpl: typeof nodemailer.createTransport = nodemailer.createTransport,
): EmailSender {
  return {
    async send(config, message) {
      if (!config.host) {
        throw new Error('SMTP host is not configured');
      }
      if (message.to.length === 0) {
        throw new Error('At least one email recipient is required');
      }

      const transporter: Transporter = createTransportImpl({
        host: config.host,
        port: config.port,
        secure: config.port === 465,
        auth: config.user ? { user: config.user, pass: config.pass } : undefined,
      });

      const info = await transporter.sendMail({
        from: config.from || config.user || 'noreply@glacanteen.local',
        to: message.to.join(', '),
        subject: message.subject,
        text: message.text,
        attachments: message.attachments,
      });

      return { messageId: String(info.messageId ?? 'sent') };
    },
  };
}

export async function resolveSmtpConfig(params: {
  supabase: CanteenSupabaseClient;
  settings: AppSettingsMap;
  encryptionKey: string;
  fallback: {
    host: string;
    port?: number;
    user: string;
    pass: string;
    from: string;
  };
}): Promise<SmtpResolvedConfig> {
  const { supabase, settings, encryptionKey, fallback } = params;
  let decryptedPass = '';

  if (encryptionKey) {
    const { data, error } = await supabase.rpc('get_decrypted_secret_setting', {
      p_key: 'smtp_password',
      p_encryption_key: encryptionKey,
    });
    if (!error && typeof data === 'string') {
      decryptedPass = data;
    }
  }

  const host = settings.smtp_host.trim() || fallback.host;
  const port = settings.smtp_port || fallback.port || 587;
  const user = settings.smtp_user.trim() || fallback.user;
  const pass = decryptedPass || fallback.pass;
  const from = fallback.from || user || 'noreply@glacanteen.local';

  return { host, port, user, pass, from };
}
