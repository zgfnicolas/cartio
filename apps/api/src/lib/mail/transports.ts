import type { Transporter } from 'nodemailer';
import type { MailAddress, MailConfig } from './mail-config.ts';
import type { Mail } from './templates.ts';

export type MailMessage = Pick<Mail, 'to' | 'subject' | 'text' | 'html'>;

export type MailTransport = {
  readonly name: 'smtp' | 'mailjet';
  send(message: MailMessage): Promise<void>;
};

/** Falla de entrega. El mensaje nunca incluye el destinatario ni el contenido. */
export class MailDeliveryError extends Error {
  readonly reason: 'http_status' | 'rejected' | 'timeout' | 'network';
  readonly status: number | undefined;

  constructor(reason: MailDeliveryError['reason'], status?: number) {
    super(status === undefined ? `mail_${reason}` : `mail_${reason}_${status}`);
    this.name = 'MailDeliveryError';
    this.reason = reason;
    this.status = status;
  }
}

// Sin comillas, barras ni saltos de línea en el nombre: no puede romper el header From.
const formatAddress = ({ name, email }: MailAddress): string =>
  name ? `"${name.replace(/["\\\r\n]/g, '')}" <${email}>` : email;

/** Solo para local (Mailpit). nodemailer se carga recién acá: producción nunca lo ejecuta. */
export function createSmtpTransport(
  config: { host: string; port: number },
  from: MailAddress,
  options: { timeoutMs?: number } = {},
): MailTransport {
  const timeoutMs = options.timeoutMs ?? 10_000;
  let transporter: Promise<Transporter> | undefined;
  return {
    name: 'smtp',
    async send(message) {
      transporter ??= import('nodemailer').then(({ default: nodemailer }) =>
        nodemailer.createTransport({
          host: config.host,
          port: config.port,
          secure: false,
          connectionTimeout: timeoutMs,
          greetingTimeout: timeoutMs,
          socketTimeout: timeoutMs,
        }),
      );
      await (await transporter).sendMail({ from: formatAddress(from), ...message });
    },
  };
}

type MailjetResponse = { Messages?: { Status?: string }[] };

/** API HTTPS de Mailjet v3.1 con `fetch`, sin SDK (ADR 0005). */
export function createMailjetTransport(
  config: { apiKey: string; apiSecret: string },
  from: MailAddress,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): MailTransport {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const auth = Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString('base64');
  const sender = from.name ? { Email: from.email, Name: from.name } : { Email: from.email };

  return {
    name: 'mailjet',
    async send(message) {
      let response: Response;
      try {
        response = await fetchImpl('https://api.mailjet.com/v3.1/send', {
          method: 'POST',
          headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            Messages: [
              {
                From: sender,
                To: [{ Email: message.to }],
                Subject: message.subject,
                TextPart: message.text,
                HTMLPart: message.html,
              },
            ],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const timedOut = error instanceof Error && error.name === 'TimeoutError';
        throw new MailDeliveryError(timedOut ? 'timeout' : 'network');
      }
      if (!response.ok) throw new MailDeliveryError('http_status', response.status);
      const body = (await response.json().catch(() => null)) as MailjetResponse | null;
      if (body?.Messages?.[0]?.Status !== 'success') {
        throw new MailDeliveryError('rejected', response.status);
      }
    },
  };
}

export function createMailTransport(
  config: MailConfig,
  options: { fetchImpl?: typeof fetch } = {},
): MailTransport {
  return config.transport.kind === 'smtp'
    ? createSmtpTransport(config.transport, config.from)
    : createMailjetTransport(config.transport, config.from, options);
}
