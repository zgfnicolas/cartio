import { describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import type { Mail } from '../../lib/mail/templates.ts';
import { createAuthController } from './auth.controller.ts';
import {
  InvalidPasswordRecoveryError,
  type AuthService,
  type PasswordChangedRecipient,
} from './auth.service.ts';

const webOrigin = 'https://cartio.example.test';
const input = { token: 'a'.repeat(43), newPassword: 'frase recuperada de prueba' };
const recipient: PasswordChangedRecipient = {
  email: 'ana@example.test',
  name: 'Ana Pérez',
  changedAt: new Date('2026-12-31T17:05:00.000Z'),
  sessionsClosed: 'all',
};
const chromeAndroid =
  'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';

function setup(resetPassword: () => Promise<PasswordChangedRecipient>, businessTimeZone?: string) {
  const sent: Mail[] = [];
  const order: string[] = [];
  const res = {
    clearCookie: vi.fn().mockReturnThis(),
    status: vi.fn(() => {
      order.push('status');
      return res;
    }),
    end: vi.fn(() => order.push('end')),
  };
  const controller = createAuthController({
    service: { resetPassword } as unknown as AuthService,
    mailer: {
      sendInBackground: (mail) => {
        order.push('mail');
        sent.push(mail);
      },
    },
    webOrigin,
    ...(businessTimeZone && { businessTimeZone }),
  });
  return { controller, res: res as unknown as Response, sent, order, resMock: res };
}

describe('controlador de recuperación de contraseña', () => {
  it('rn22 responde 204 y después manda el aviso con el dispositivo y el alcance que devuelve el servicio', async () => {
    const { controller, res, sent, order, resMock } = setup(() => Promise.resolve(recipient));
    await controller.resetPassword(input, chromeAndroid, res);

    expect(resMock.status).toHaveBeenCalledWith(204);
    expect(order.at(-1)).toBe('mail');
    expect(order.indexOf('end')).toBeLessThan(order.indexOf('mail'));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ kind: 'password_changed', to: 'ana@example.test' });
    expect(sent[0]?.text).toContain('Dispositivo: Chrome en Android');
    expect(sent[0]?.text).toContain('Sesiones: Cerramos todas tus sesiones');
    expect(sent[0]?.text).toContain('Fecha: 31/12/2026 14:05 (hora de Argentina)');
  });

  it.each([
    ['Mozilla/5.0 Firefox/140.0', 'Dispositivo: Firefox'],
    ['Mozilla/5.0 (Windows NT 10.0)', 'Dispositivo: Windows'],
    [null, 'Dispositivo: Un dispositivo desconocido'],
  ])('rn22 el aviso con el user-agent %s dice "%s"', async (userAgent, expected) => {
    const { controller, res, sent } = setup(() => Promise.resolve(recipient));
    await controller.resetPassword(input, userAgent, res);
    expect(sent[0]?.text).toContain(expected);
  });

  it('rn22 un user-agent hostil no se refleja en el mail', async () => {
    const { controller, res, sent } = setup(() => Promise.resolve(recipient));
    await controller.resetPassword(input, '<script>x</script>\r\nChrome/1 (Windows)', res);
    expect(sent[0]?.html).not.toContain('<script>');
    expect(sent[0]?.text).toContain('Dispositivo: Chrome en Windows');
  });

  it('rn22 usa la zona horaria de negocio que recibe', async () => {
    const { controller, res, sent } = setup(() => Promise.resolve(recipient), 'UTC');
    await controller.resetPassword(input, null, res);
    expect(sent[0]?.text).toContain('Fecha: 31/12/2026 17:05');
  });

  it('rn22 con un enlace inválido responde 400 y no manda ningún mail', async () => {
    const { controller, res, sent, resMock } = setup(() =>
      Promise.reject(new InvalidPasswordRecoveryError()),
    );
    await expect(controller.resetPassword(input, chromeAndroid, res)).rejects.toMatchObject({
      status: 400,
      code: 'invalid_password_recovery',
    });
    expect(sent).toHaveLength(0);
    expect(resMock.status).not.toHaveBeenCalled();
  });
});
