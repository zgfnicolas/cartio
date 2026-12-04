import {
  registerResponseSchema,
  type RegisterRequest,
  type VerifyEmailRequest,
} from '@cartio/shared';
import type { Response } from 'express';
import type { Mailer } from '../../lib/mail/mailer.ts';
import { renderMail } from '../../lib/mail/templates.ts';
import { ApiError } from '../../middlewares/problem.ts';
import { InvalidEmailVerificationError, type AuthService } from './auth.service.ts';

export type AuthControllerDeps = {
  service: AuthService;
  mailer: Pick<Mailer, 'sendInBackground'>;
  webOrigin: string;
};

const registrationAccepted = registerResponseSchema.parse({
  message: 'Revisá tu email para continuar',
});

export function createAuthController({ service, mailer, webOrigin }: AuthControllerDeps) {
  return {
    async register(input: RegisterRequest, res: Response) {
      const mail = await service.register(input);
      res.status(202).json(registrationAccepted);
      mailer.sendInBackground(renderMail(mail, webOrigin));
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
      res.status(204).end();
    },
  };
}
