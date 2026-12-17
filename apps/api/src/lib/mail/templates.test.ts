import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { buildTokenLink, escapeHtml, renderMail, type MailTemplateInput } from './templates.ts';

const ORIGIN = 'https://cartio.example.test';
const TOKEN = 'abc_DEF-123';

const inputs: Array<Exclude<MailTemplateInput, { kind: 'merchant_onboarding_request' }>> = [
  { kind: 'email_verification', to: 'a@example.test', name: 'Ana Pérez', token: TOKEN },
  { kind: 'password_reset', to: 'a@example.test', name: 'Ana Pérez', token: TOKEN },
  {
    kind: 'owner_welcome',
    to: 'a@example.test',
    name: 'Ana Pérez',
    merchantName: 'Café <b>Centro</b>',
    token: TOKEN,
  },
  { kind: 'registration_attempt', to: 'a@example.test', name: 'Ana Pérez' },
];

describe('escapeHtml', () => {
  it('escapa los caracteres especiales de HTML', () => {
    assert.equal(
      escapeHtml(`<a href="x">'&'</a>`),
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});

describe('buildTokenLink', () => {
  it('pone el token en el fragmento, nunca en el query', () => {
    const link = buildTokenLink(ORIGIN, '/verificar-email', 'a b&c');
    assert.equal(link, 'https://cartio.example.test/verificar-email#token=a%20b%26c');
    assert.equal(new URL(link).search, '');
  });
});

describe('renderMail', () => {
  it('escapa el nombre en el HTML de todas las plantillas', () => {
    for (const input of inputs) {
      const mail = renderMail({ ...input, name: '<script>alert(1)</script> Pérez' }, ORIGIN);
      assert.ok(!mail.html.includes('<script>'), input.kind);
      assert.ok(mail.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), input.kind);
    }
  });

  it('saluda con el nombre de pila', () => {
    const mail = renderMail(inputs[0] as MailTemplateInput, ORIGIN);
    assert.match(mail.text, /^Hola, Ana:/);
  });

  it('sin nombre saluda solo con "Hola:"', () => {
    const mail = renderMail(
      { kind: 'email_verification', to: 'a@example.test', name: '   ', token: TOKEN },
      ORIGIN,
    );
    assert.match(mail.text, /^Hola:\n/);
  });

  it('rn22 el enlace de verificación lleva el token en el fragmento y vence en 24 horas', () => {
    const mail = renderMail(inputs[0] as MailTemplateInput, ORIGIN);
    assert.equal(mail.subject, 'Verificá tu email en Cartio');
    assert.ok(mail.text.includes(`${ORIGIN}/verificar-email#token=${TOKEN}`));
    assert.ok(mail.html.includes(`${ORIGIN}/verificar-email#token=${TOKEN}`));
    assert.match(mail.text, /24 horas/);
    assert.ok(!mail.text.includes('?token='));
  });

  it('rn22 el enlace de recuperación vence en 1 hora', () => {
    const mail = renderMail(inputs[1] as MailTemplateInput, ORIGIN);
    assert.ok(mail.text.includes(`${ORIGIN}/recuperar-contrasena#token=${TOKEN}`));
    assert.match(mail.text, /1 hora/);
  });

  it('rn20 la bienvenida del dueño escapa el nombre del comercio y vence en 24 horas', () => {
    const mail = renderMail(inputs[2] as MailTemplateInput, ORIGIN);
    assert.ok(mail.text.includes(`${ORIGIN}/definir-contrasena#token=${TOKEN}`));
    assert.ok(mail.html.includes('Café &lt;b&gt;Centro&lt;/b&gt;'));
    assert.match(mail.text, /24 horas/);
  });

  it('el aviso de intento de registro no lleva ningún enlace con token', () => {
    const mail = renderMail(inputs[3] as MailTemplateInput, ORIGIN);
    assert.ok(!mail.text.includes('#token='));
    assert.ok(!mail.html.includes('#token='));
  });

  it('arma la solicitud de comercio escapando HTML, sanitizando el asunto y enlazando al panel admin (#291)', () => {
    const withOptionals = renderMail(
      {
        kind: 'merchant_onboarding_request',
        to: 'admin@cartio.example.test',
        merchantName: 'Café <script>alert(1)</script>\r\nSur',
        typeSlug: 'cafe',
        address: 'Junín & Salta <b>1420</b>',
        ownerName: 'Lucía "Lu" <Gómez>',
        ownerEmail: 'lucia@example.test',
        phone: '+54 379 <4401122>',
        notes: 'Lunes a sábado & feriados',
      },
      ORIGIN,
    );

    assert.equal(withOptionals.to, 'admin@cartio.example.test');
    assert.equal(
      withOptionals.subject,
      'Nueva solicitud de comercio: Café <script>alert(1)</script> Sur',
    );
    assert.ok(!withOptionals.html.includes('<script>'));
    assert.ok(!withOptionals.html.includes('<b>'));
    assert.ok(withOptionals.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(withOptionals.html.includes('Junín &amp; Salta &lt;b&gt;1420&lt;/b&gt;'));
    assert.ok(
      withOptionals.html.includes('Lucía &quot;Lu&quot; &lt;Gómez&gt; (lucia@example.test)'),
    );
    assert.ok(withOptionals.html.includes('Tipo de comercio: Cafetería (cafe)'));
    assert.ok(withOptionals.html.includes('Teléfono: +54 379 &lt;4401122&gt;'));
    assert.ok(withOptionals.html.includes('Notas: Lunes a sábado &amp; feriados'));
    assert.ok(withOptionals.html.includes(`${ORIGIN}/admin/comercios/nuevo`));
    assert.ok(withOptionals.text.includes('Comercio: Café <script>alert(1)</script>\r\nSur'));
    assert.ok(withOptionals.text.includes('Tipo de comercio: Cafetería (cafe)'));
    assert.ok(withOptionals.text.includes('Dirección: Junín & Salta <b>1420</b>'));
    assert.ok(withOptionals.text.includes('Contacto: Lucía "Lu" <Gómez> (lucia@example.test)'));

    const withoutOptionals = renderMail(
      {
        kind: 'merchant_onboarding_request',
        to: 'admin@cartio.example.test',
        merchantName: 'Helados Polo',
        typeSlug: 'ice_cream_shop',
        address: 'San Martín 500',
        ownerName: 'Carlos Pérez',
        ownerEmail: 'carlos@example.test',
      },
      ORIGIN,
    );
    assert.ok(!withoutOptionals.text.includes('Teléfono:'));
    assert.ok(!withoutOptionals.text.includes('Notas:'));
  });
});
