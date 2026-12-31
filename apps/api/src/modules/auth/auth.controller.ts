import {
  forgotPasswordResponseSchema,
  registerResponseSchema,
  type RegisterRequest,
  type ResetPasswordRequest,
  type VerifyEmailRequest,
} from '@cartio/shared';
import type { Response } from 'express';
import type { Mailer } from '../../lib/mail/mailer.ts';
import { renderMail } from '../../lib/mail/templates.ts';
import { ApiError } from '../../middlewares/problem.ts';
import { clearSessionCookies } from './auth-cookie.ts';
import { describeUserAgent } from './auth-user-agent.ts';
import {
  InvalidEmailVerificationError,
  InvalidPasswordRecoveryError,
  InvalidVerificationRequesterError,
  type AuthService,
} from './auth.service.ts';

export type AuthControllerDeps = {
  service: AuthService;
  mailer: Pick<Mailer, 'sendInBackground'>;
  webOrigin: string;
  /** Zona de la fecha que muestran los mails (`BUSINESS_TZ`). */
  businessTimeZone?: string;
};

const registrationAccepted = registerResponseSchema.parse({
  message: 'Revisá tu email para continuar',
});
const recoveryAccepted = forgotPasswordResponseSchema.parse({
  message: 'Si el email corresponde a una cuenta, te vamos a enviar un enlace',
});
const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

export function createAuthController({
  service,
  mailer,
  webOrigin,
  businessTimeZone,
}: AuthControllerDeps) {
  return {
    async forgotPassword(email: string, res: Response) {
      const mail = await service.requestPasswordRecovery(email);
      res.status(202).json(recoveryAccepted);
      if (mail) mailer.sendInBackground(renderMail(mail, webOrigin));
    },

    async resetPassword(input: ResetPasswordRequest, userAgent: string | null, res: Response) {
      let recipient;
      try {
        recipient = await service.resetPassword(input);
      } catch (error) {
        if (error instanceof InvalidPasswordRecoveryError) {
          throw new ApiError(400, 'invalid_password_recovery', 'El enlace no es válido o venció');
        }
        throw error;
      }
      // El servicio revocó todas las sesiones de la cuenta: este navegador tampoco queda con una.
      clearSessionCookies(res);
      res.status(204).end();
      // RN-22: el aviso sale después de responder y solo si el cambio se confirmó.
      const { browser, os } = describeUserAgent(userAgent);
      mailer.sendInBackground(
        renderMail(
          {
            kind: 'password_changed',
            to: recipient.email,
            name: recipient.name,
            changedAt: recipient.changedAt,
            device: browser && os ? `${browser} en ${os}` : (browser ?? os),
            sessionsClosed: 'all',
          },
          webOrigin,
          businessTimeZone ? { timeZone: businessTimeZone } : {},
        ),
      );
    },
    async register(input: RegisterRequest, res: Response) {
      const mail = await service.register(input);
      res.status(202).json(registrationAccepted);
      mailer.sendInBackground(renderMail(mail, webOrigin));
    },

    async resendVerification(
      userId: string | undefined,
      consumeQuota: (email: string) => void,
      res: Response,
    ) {
      if (!userId) throw unauthenticated();
      const mail = await service
        .resendVerification(userId, consumeQuota)
        .catch((error: unknown) => {
          if (error instanceof InvalidVerificationRequesterError) throw unauthenticated();
          throw error;
        });
      res.status(202).json(registrationAccepted);
      if (mail) mailer.sendInBackground(renderMail(mail, webOrigin));
    },

    async verifyEmail(input: VerifyEmailRequest, res: Response) {
      try {
        await service.verifyEmail(input);
      } catch (error) {
        if (error instanceof InvalidEmailVerificationError) {
          throw new ApiError(400, 'invalid_email_verification', 'El enlace no es válido o venció');
        }
        throw error;
      }
      // El servicio revocó todas las sesiones de la cuenta (RN-22): se limpian las de este navegador.
      clearSessionCookies(res);
      res.status(204).end();
    },
  };
}
