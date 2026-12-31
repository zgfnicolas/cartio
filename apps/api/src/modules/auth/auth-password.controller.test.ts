import type { Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { Mail } from '../../lib/mail/templates.ts';
import { createPasswordController } from './auth-password.controller.ts';
import { PasswordChangeError } from './auth-password.service.ts';
import type { PasswordChangedRecipient } from './auth.service.ts';

const user = { id: '5acf62c6-bad3-4b52-88d1-50214def5e54', familyId: 'familia' };
const input = {
  currentPassword: 'actual',
  newPassword: 'una frase nueva larga',
  signOutOtherSessions: true,
};
const recipient: PasswordChangedRecipient = {
  email: 'ana@example.test',
  name: 'Ana',
  changedAt: new Date('2026-12-31T17:05:00.000Z'),
  sessionsClosed: 'others',
};
const chromeAndroid =
  'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';

function setup(changePassword: () => Promise<PasswordChangedRecipient>) {
  const sent: Mail[] = [];
  const order: string[] = [];
  const res = {
    status: vi.fn(() => res),
    end: vi.fn(() => order.push('end')),
  };
  const controller = createPasswordController({
    service: { changePassword },
    mailer: {
      sendInBackground: (mail) => {
        order.push('mail');
        sent.push(mail);
      },
    },
    webOrigin: 'https://cartio.example.test',
  });
  return { controller, res: res as unknown as Response, resMock: res, sent, order };
}

describe('controlador de cambio de contraseña (RN-46)', () => {
  it('rn46 responde 204 y después manda el aviso con el dispositivo y las sesiones cerradas', async () => {
    const { controller, res, resMock, sent, order } = setup(() => Promise.resolve(recipient));
    await controller.change(user, input, chromeAndroid, res);

    expect(resMock.status).toHaveBeenCalledWith(204);
    expect(order).toEqual(['end', 'mail']);
    expect(sent[0]).toMatchObject({ kind: 'password_changed', to: 'ana@example.test' });
    expect(sent[0]?.text).toContain('Dispositivo: Chrome en Android');
    expect(sent[0]?.text).toContain('Sesiones: Cerramos tus otras sesiones');
  });

  it('rn46 con las otras sesiones abiertas el aviso lo dice', async () => {
    const { controller, res, sent } = setup(() =>
      Promise.resolve({ ...recipient, sessionsClosed: 'none' }),
    );
    await controller.change(user, input, null, res);
    expect(sent[0]?.text).toContain('Tus otras sesiones siguen abiertas');
  });

  it.each([
    ['invalid_password', 403],
    ['password_unchanged', 400],
    ['demo_account_locked', 403],
    ['unauthenticated', 401],
  ] as const)('rn46 traduce %s a %i y no manda mail', async (code, status) => {
    const { controller, res, resMock, sent } = setup(() =>
      Promise.reject(new PasswordChangeError(code)),
    );
    await expect(controller.change(user, input, chromeAndroid, res)).rejects.toMatchObject({
      status,
      code,
    });
    expect(sent).toHaveLength(0);
    expect(resMock.status).not.toHaveBeenCalled();
  });

  it('rn46 sin usuario autenticado responde 401', async () => {
    const { controller, res } = setup(() => Promise.resolve(recipient));
    await expect(controller.change(undefined, input, null, res)).rejects.toMatchObject({
      status: 401,
    });
  });
});
