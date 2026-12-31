import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { createMailer, DAILY_MAIL_LIMIT, HARD_MAIL_LIMIT, type MailLogger } from './mailer.ts';
import type { Mail } from './templates.ts';
import { MailDeliveryError, type MailMessage, type MailTransport } from './transports.ts';

// El asunto repite el tipo para poder saber, desde el transporte, qué mails salieron.
const mail = (kind: Mail['kind'] = 'password_reset'): Mail => ({
  kind,
  to: 'persona@example.test',
  subject: kind,
  text: 'Texto',
  html: '<p>Texto</p>',
});

function fakeTransport(fail?: Error): MailTransport & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return {
    name: 'smtp',
    sent,
    send(message) {
      sent.push(message);
      return fail ? Promise.reject(fail) : Promise.resolve();
    },
  };
}

function fakeLogger(): MailLogger & { entries: { level: string; fields: object }[] } {
  const entries: { level: string; fields: object }[] = [];
  return {
    entries,
    info: (fields) => entries.push({ level: 'info', fields }),
    warn: (fields) => entries.push({ level: 'warn', fields }),
  };
}

describe('createMailer', () => {
  it('vuelve enseguida y manda el mail después, sin que el pedido lo espere', async () => {
    const transport = fakeTransport();
    const logger = fakeLogger();
    const mailer = createMailer({ transport, logger });

    assert.equal(mailer.sendInBackground(mail()), undefined);
    assert.equal(transport.sent.length, 0);

    await mailer.drain();
    assert.deepEqual(transport.sent, [
      {
        to: 'persona@example.test',
        subject: 'password_reset',
        text: 'Texto',
        html: '<p>Texto</p>',
      },
    ]);
    assert.deepEqual(logger.entries[0], {
      level: 'info',
      fields: { event: 'mail.sent', kind: 'password_reset', transport: 'smtp' },
    });
  });

  it('captura el error del transporte y lo loguea sin el email', async () => {
    const transport = fakeTransport(new MailDeliveryError('http_status', 500));
    const logger = fakeLogger();
    const mailer = createMailer({ transport, logger });

    mailer.sendInBackground(mail());
    await mailer.drain();

    assert.equal(logger.entries.length, 1);
    assert.equal(logger.entries[0]?.level, 'warn');
    assert.deepEqual(logger.entries[0]?.fields, {
      event: 'mail.failed',
      kind: 'password_reset',
      transport: 'smtp',
      errorName: 'MailDeliveryError',
      reason: 'mail_http_status_500',
    });
    assert.ok(!JSON.stringify(logger.entries).includes('persona@example.test'));
  });

  it('no loguea el mensaje de errores ajenos, que pueden traer la dirección', async () => {
    const transport = fakeTransport(new Error('550 rechazado: <persona@example.test>'));
    const logger = fakeLogger();
    const mailer = createMailer({ transport, logger });

    mailer.sendInBackground(mail());
    await mailer.drain();

    assert.ok(!JSON.stringify(logger.entries).includes('persona@example.test'));
  });

  it('rnf08 al llegar al tope diario solo dejan pasar los mails de seguridad de la cuenta', async () => {
    const transport = fakeTransport();
    const logger = fakeLogger();
    const mailer = createMailer({ transport, logger, dailyLimit: 2 });

    mailer.sendInBackground(mail('owner_welcome'));
    mailer.sendInBackground(mail('merchant_onboarding_request'));
    mailer.sendInBackground(mail('registration_attempt'));
    mailer.sendInBackground(mail('password_reset'));
    mailer.sendInBackground(mail('password_changed'));
    mailer.sendInBackground(mail('email_verification'));
    await mailer.drain();

    assert.deepEqual(
      transport.sent.map((message) => message.subject),
      [
        'owner_welcome',
        'merchant_onboarding_request',
        'password_reset',
        'password_changed',
        'email_verification',
      ],
    );
    assert.deepEqual(
      logger.entries.filter((entry) => entry.level === 'warn').map((entry) => entry.fields),
      [{ event: 'mail.skipped_daily_limit', kind: 'registration_attempt', transport: 'smtp' }],
    );
  });

  it('rnf08 el tope duro corta también los mails de seguridad y deja margen sobre el plan de Mailjet', async () => {
    const transport = fakeTransport();
    const logger = fakeLogger();
    const mailer = createMailer({ transport, logger, dailyLimit: 1, hardLimit: 3 });

    for (const kind of [
      'registration_attempt',
      'password_reset',
      'email_verification',
      'password_changed',
      'password_reset',
    ] as const) {
      mailer.sendInBackground(mail(kind));
    }
    await mailer.drain();

    assert.deepEqual(
      transport.sent.map((message) => message.subject),
      ['registration_attempt', 'password_reset', 'email_verification'],
    );
    assert.deepEqual(
      logger.entries.filter((entry) => entry.level === 'warn').map((entry) => entry.fields),
      [
        { event: 'mail.skipped_hard_limit', kind: 'password_changed', transport: 'smtp' },
        { event: 'mail.skipped_hard_limit', kind: 'password_reset', transport: 'smtp' },
      ],
    );
    assert.ok(HARD_MAIL_LIMIT > DAILY_MAIL_LIMIT && HARD_MAIL_LIMIT < 200);
  });

  it('drain también espera los envíos encolados mientras drena', async () => {
    const transport = fakeTransport();
    const mailer = createMailer({ transport, logger: fakeLogger() });

    mailer.sendInBackground(mail());
    const draining = mailer.drain();
    mailer.sendInBackground(mail());
    await draining;

    assert.equal(transport.sent.length, 2);
  });

  it('rnf08 el contador del tope se reinicia al cambiar el día UTC', async () => {
    const transport = fakeTransport();
    let now = new Date('2026-12-03T23:59:00Z');
    const mailer = createMailer({ transport, logger: fakeLogger(), dailyLimit: 1, now: () => now });

    mailer.sendInBackground(mail('registration_attempt'));
    mailer.sendInBackground(mail('registration_attempt'));
    now = new Date('2026-12-04T00:00:30Z');
    mailer.sendInBackground(mail('registration_attempt'));
    await mailer.drain();

    assert.equal(transport.sent.length, 2);
  });
});
