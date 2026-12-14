// Configuración del envío de mails (ADR 0005, nota del 2026-11-30): SMTP a Mailpit en local y la
// API HTTPS de Mailjet en prueba y producción, porque Render gratuito bloquea SMTP.

export type MailAddress = { name?: string; email: string };

export type MailTransportConfig =
  | { kind: 'smtp'; host: string; port: number }
  | { kind: 'mailjet'; apiKey: string; apiSecret: string };

export type MailConfig = {
  transport: MailTransportConfig;
  from: MailAddress;
  webOrigin: string;
};

const DEV_MAIL_FROM = 'Cartio <no-reply@cartio.local>';
const DEV_WEB_ORIGIN = 'http://localhost:5173';

const blank = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value.trim();

/** "Cartio <no-reply@ejemplo.com>" o "no-reply@ejemplo.com"; `null` si no es una dirección. */
export function parseMailAddress(raw: string): MailAddress | null {
  const match = /^(.*?)\s*<([^<>\s]+)>$/.exec(raw.trim());
  const name = match ? match[1]?.trim() : undefined;
  const email = match ? match[2] : raw.trim();
  if (email === undefined || !/^[^@\s<>]+@[^@\s<>]+$/.test(email)) return null;
  return name ? { name, email } : { email };
}

/**
 * Valida las variables de entorno del envío de mails.
 *
 * @throws {Error} Un solo error con una línea por variable con problema, sin sus valores.
 */
export function loadMailConfig(source: Readonly<Record<string, string | undefined>>): MailConfig {
  const production = source.NODE_ENV === 'production';
  const problems: string[] = [];

  const transportKind = blank(source.MAIL_TRANSPORT) ?? 'smtp';
  let transport: MailTransportConfig | undefined;
  if (transportKind === 'smtp') {
    if (production) problems.push('- MAIL_TRANSPORT: en producción tiene que ser mailjet');
    const portRaw = blank(source.SMTP_PORT) ?? '1025';
    const port = Number(portRaw);
    if (!/^\d+$/.test(portRaw) || port < 1 || port > 65535) {
      problems.push('- SMTP_PORT: tiene que ser un número entre 1 y 65535');
    }
    transport = { kind: 'smtp', host: blank(source.SMTP_HOST) ?? 'localhost', port };
  } else if (transportKind === 'mailjet') {
    const apiKey = blank(source.MAILJET_API_KEY);
    const apiSecret = blank(source.MAILJET_API_SECRET);
    if (!apiKey)
      problems.push('- MAILJET_API_KEY: falta; es obligatoria con MAIL_TRANSPORT=mailjet');
    if (!apiSecret) {
      problems.push('- MAILJET_API_SECRET: falta; es obligatoria con MAIL_TRANSPORT=mailjet');
    }
    if (apiKey && apiSecret) transport = { kind: 'mailjet', apiKey, apiSecret };
  } else {
    problems.push('- MAIL_TRANSPORT: tiene que ser smtp o mailjet');
  }

  const fromRaw = blank(source.MAIL_FROM);
  if (!fromRaw && production) problems.push('- MAIL_FROM: falta; en producción es obligatoria');
  const from = parseMailAddress(fromRaw ?? DEV_MAIL_FROM);
  if (fromRaw && !from) problems.push('- MAIL_FROM: tiene que ser "Nombre <email>" o un email');

  const originRaw = blank(source.WEB_ORIGIN);
  if (!originRaw && production) problems.push('- WEB_ORIGIN: falta; en producción es obligatoria');
  let webOrigin = DEV_WEB_ORIGIN;
  if (originRaw) {
    try {
      const url = new URL(originRaw);
      const allowed = production ? url.protocol === 'https:' : /^https?:$/.test(url.protocol);
      if (!allowed) throw new Error('protocolo');
      webOrigin = url.origin;
    } catch {
      problems.push(
        production
          ? '- WEB_ORIGIN: tiene que ser una URL https'
          : '- WEB_ORIGIN: tiene que ser una URL http o https',
      );
    }
  }

  if (problems.length > 0 || !transport || !from) {
    throw new Error(`Configuración inválida de los mails:\n${problems.join('\n')}`);
  }
  return { transport, from, webOrigin };
}
