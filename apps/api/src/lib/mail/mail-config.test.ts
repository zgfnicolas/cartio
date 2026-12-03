import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadMailConfig, parseMailAddress } from './mail-config.ts';

describe('loadMailConfig', () => {
  it('en desarrollo sin variables usa Mailpit, un remitente local y la web de Vite', () => {
    assert.deepEqual(loadMailConfig({}), {
      transport: { kind: 'smtp', host: 'localhost', port: 1025 },
      from: { name: 'Cartio', email: 'no-reply@cartio.local' },
      webOrigin: 'http://localhost:5173',
    });
  });

  it('con mailjet exige las dos claves y las nombra sin mostrar los valores', () => {
    assert.throws(
      () => loadMailConfig({ MAIL_TRANSPORT: 'mailjet', MAILJET_API_KEY: 'clave-visible' }),
      (error: Error) => {
        assert.match(error.message, /- MAILJET_API_SECRET: falta/);
        assert.ok(!error.message.includes('clave-visible'));
        return true;
      },
    );
  });

  it('en producción exige mailjet, MAIL_FROM y WEB_ORIGIN', () => {
    assert.throws(
      () => loadMailConfig({ NODE_ENV: 'production' }),
      (error: Error) => {
        assert.match(error.message, /- MAIL_TRANSPORT: en producción tiene que ser mailjet/);
        assert.match(error.message, /- MAIL_FROM: falta/);
        assert.match(error.message, /- WEB_ORIGIN: falta/);
        return true;
      },
    );
  });

  it('en producción acepta mailjet con remitente y una WEB_ORIGIN https, sin la barra final', () => {
    const config = loadMailConfig({
      NODE_ENV: 'production',
      MAIL_TRANSPORT: 'mailjet',
      MAILJET_API_KEY: 'k',
      MAILJET_API_SECRET: 's',
      MAIL_FROM: 'Cartio <remitente@example.test>',
      WEB_ORIGIN: 'https://cartio.example.test/',
    });
    assert.deepEqual(config.transport, { kind: 'mailjet', apiKey: 'k', apiSecret: 's' });
    assert.equal(config.webOrigin, 'https://cartio.example.test');
  });

  it('en producción rechaza una WEB_ORIGIN http', () => {
    assert.throws(
      () =>
        loadMailConfig({
          NODE_ENV: 'production',
          MAIL_TRANSPORT: 'mailjet',
          MAILJET_API_KEY: 'k',
          MAILJET_API_SECRET: 's',
          MAIL_FROM: 'remitente@example.test',
          WEB_ORIGIN: 'http://cartio.example.test',
        }),
      /- WEB_ORIGIN: tiene que ser una URL https/,
    );
  });

  it('rechaza un transporte desconocido, un SMTP_PORT inválido y un MAIL_FROM sin email', () => {
    assert.throws(
      () => loadMailConfig({ MAIL_TRANSPORT: 'carta', MAIL_FROM: 'Cartio' }),
      (error: Error) => {
        assert.match(error.message, /- MAIL_TRANSPORT: /);
        assert.match(error.message, /- MAIL_FROM: /);
        return true;
      },
    );
    assert.throws(() => loadMailConfig({ SMTP_PORT: '70000' }), /- SMTP_PORT: /);
    assert.throws(() => loadMailConfig({ SMTP_PORT: 'abc' }), /- SMTP_PORT: /);
  });
});

describe('parseMailAddress', () => {
  it('separa nombre y email, o acepta solo el email', () => {
    assert.deepEqual(parseMailAddress('Cartio <a@example.test>'), {
      name: 'Cartio',
      email: 'a@example.test',
    });
    assert.deepEqual(parseMailAddress('a@example.test'), { email: 'a@example.test' });
    assert.equal(parseMailAddress('sin arroba'), null);
  });
});
