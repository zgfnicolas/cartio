import type { Mail, MailKind } from './templates.ts';
import { MailDeliveryError, type MailTransport } from './transports.ts';

// RNF-08: 150 mails por día en total (de los 200 del plan gratuito de Mailjet). Al llegar, solo
// salen los mails de seguridad de la cuenta (#433): verificación, recuperación y aviso de cambio.
export const DAILY_MAIL_LIMIT = 150;
// Tope duro, para todos los tipos: deja 10 mails de margen sobre los 200 de Mailjet, así quien
// pida muchas recuperaciones desde muchas IP no deja sin verificación a las personas reales.
export const HARD_MAIL_LIMIT = 190;

const PRIORITY_KINDS: ReadonlySet<MailKind> = new Set<MailKind>([
  'email_verification',
  'password_reset',
  'password_changed',
]);

export type MailLogger = {
  info(fields: object, message: string): void;
  warn(fields: object, message: string): void;
};

export type Mailer = {
  /** Encola el envío y vuelve enseguida: el mail sale después de responder. Nunca lanza. */
  sendInBackground(mail: Mail): void;
  /** Espera los envíos en curso, incluidos los que se encolen mientras tanto (apagado y tests). */
  drain(): Promise<void>;
};

export type MailerDeps = {
  transport: MailTransport;
  logger: MailLogger;
  now?: () => Date;
  dailyLimit?: number;
  hardLimit?: number;
};

// Día UTC, como el cupo de Mailjet. El contador vive en memoria: se pierde si Render reinicia o
// duerme (decisión 2 de docs/plans/34-mail-and-storage-adapters.md).
const utcDay = (date: Date): string => date.toISOString().slice(0, 10);

export function createMailer(deps: MailerDeps): Mailer {
  const { transport, logger } = deps;
  const now = deps.now ?? (() => new Date());
  const dailyLimit = deps.dailyLimit ?? DAILY_MAIL_LIMIT;
  const hardLimit = deps.hardLimit ?? HARD_MAIL_LIMIT;
  const pending = new Set<Promise<void>>();
  let day = utcDay(now());
  let sentToday = 0;

  return {
    sendInBackground(mail) {
      const today = utcDay(now());
      if (today !== day) {
        day = today;
        sentToday = 0;
      }
      const fields = { kind: mail.kind, transport: transport.name };
      if (sentToday >= hardLimit) {
        logger.warn({ event: 'mail.skipped_hard_limit', ...fields }, 'Tope duro de mails');
        return;
      }
      if (sentToday >= dailyLimit && !PRIORITY_KINDS.has(mail.kind)) {
        logger.warn({ event: 'mail.skipped_daily_limit', ...fields }, 'Tope diario de mails');
        return;
      }
      // Cuenta también los envíos que después fallan: es conservador, como cuenta Mailjet.
      sentToday += 1;

      // setImmediate: el envío arranca después de que el controlador terminó de responder, así el
      // tiempo de respuesta no depende del mail ni revela si un email existe (HU-01, HU-23).
      const { to, subject, text, html } = mail;
      const task = new Promise<void>((resolve) => setImmediate(resolve))
        .then(() => transport.send({ to, subject, text, html }))
        .then(
          () => logger.info({ event: 'mail.sent', ...fields }, 'Mail enviado'),
          (error: unknown) =>
            logger.warn(
              {
                event: 'mail.failed',
                ...fields,
                errorName: error instanceof Error ? error.name : 'UnknownError',
                // Solo el motivo de los errores propios: los de SMTP pueden traer la dirección.
                ...(error instanceof MailDeliveryError && { reason: error.message }),
              },
              'No se pudo enviar el mail',
            ),
        )
        .finally(() => pending.delete(task));
      pending.add(task);
    },

    async drain() {
      // En bucle: también espera los envíos que se encolen mientras drena.
      while (pending.size > 0) await Promise.allSettled([...pending]);
    },
  };
}
