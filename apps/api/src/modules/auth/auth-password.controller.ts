import type { ChangePasswordRequest } from '@cartio/shared';
import type { Response } from 'express';
import type { Mailer } from '../../lib/mail/mailer.ts';
import { renderMail } from '../../lib/mail/templates.ts';
import { ApiError } from '../../middlewares/problem.ts';
import { PasswordChangeError, type PasswordService } from './auth-password.service.ts';
import { describeDevice } from './auth-user-agent.ts';

export type PasswordControllerDeps = {
  service: PasswordService;
  mailer: Pick<Mailer, 'sendInBackground'>;
  webOrigin: string;
  /** Zona de la fecha que muestra el mail (`BUSINESS_TZ`). */
  businessTimeZone?: string;
};

function toApiError(error: unknown): never {
  if (!(error instanceof PasswordChangeError)) throw error;
  switch (error.code) {
    case 'unauthenticated':
      throw new ApiError(401, error.code, 'Iniciá sesión para continuar');
    case 'invalid_password':
      throw new ApiError(403, error.code, 'La contraseña actual es incorrecta');
    case 'password_unchanged':
      throw new ApiError(400, error.code, 'Elegí una contraseña distinta de la actual');
    case 'demo_account_locked':
      throw new ApiError(403, error.code, 'Las cuentas de demo no pueden cambiar la contraseña');
  }
}

export function createPasswordController({
  service,
  mailer,
  webOrigin,
  businessTimeZone,
}: PasswordControllerDeps) {
  return {
    async change(
      user: { id: string; familyId?: string | undefined } | undefined,
      input: ChangePasswordRequest,
      userAgent: string | null,
      res: Response,
    ) {
      if (!user) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      const recipient = await service
        .changePassword({ ...input, userId: user.id, familyId: user.familyId })
        .catch(toApiError);
      res.status(204).end();
      // RN-46: el aviso sale después de responder y solo si el cambio se confirmó.
      mailer.sendInBackground(
        renderMail(
          {
            kind: 'password_changed',
            to: recipient.email,
            name: recipient.name,
            changedAt: recipient.changedAt,
            device: describeDevice(userAgent),
            sessionsClosed: recipient.sessionsClosed,
          },
          webOrigin,
          businessTimeZone ? { timeZone: businessTimeZone } : {},
        ),
      );
    },
  };
}
