import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTokenLink, escapeHtml, renderMail, type MailTemplateInput } from './templates.ts';

const ORIGIN = 'https://cartio.example.test';
const TOKEN = 'abc_DEF-123';

const inputs: MailTemplateInput[] = [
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
    const mail = renderMail({ ...(inputs[0] as MailTemplateInput), name: '   ' }, ORIGIN);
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
});
