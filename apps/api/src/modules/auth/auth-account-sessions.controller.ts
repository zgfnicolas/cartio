import { userSessionListResponseSchema } from '@cartio/shared';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../../middlewares/auth.types.ts';
import { ApiError } from '../../middlewares/problem.ts';
import {
  AccountSessionError,
  type AccountSessionsService,
  type CurrentSession,
} from './auth-account-sessions.service.ts';

const sessionProblems = {
  unauthenticated: { status: 401, code: 'unauthenticated', title: 'Iniciá sesión para continuar' },
  session_not_found: { status: 404, code: 'not_found', title: 'No encontramos esa sesión' },
  shared_account: {
    status: 403,
    code: 'shared_account',
    title: 'Esta cuenta de demo la comparten varias personas',
  },
} as const;

function toApiError(error: unknown): never {
  if (!(error instanceof AccountSessionError)) throw error;
  const { status, code, title } = sessionProblems[error.code];
  throw new ApiError(status, code, title);
}

function currentSession(user: AuthenticatedUser | undefined): CurrentSession {
  if (!user) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
  return { userId: user.id, familyId: user.familyId };
}

export function createAccountSessionsController(service: AccountSessionsService) {
  return {
    async list(user: AuthenticatedUser | undefined, res: Response) {
      const sessions = await service.list(currentSession(user)).catch(toApiError);
      res.status(200).json(userSessionListResponseSchema.parse(sessions));
    },

    async revoke(user: AuthenticatedUser | undefined, sessionId: string, res: Response) {
      await service.revoke(currentSession(user), sessionId).catch(toApiError);
      res.status(204).end();
    },

    async revokeOthers(user: AuthenticatedUser | undefined, res: Response) {
      await service.revokeOthers(currentSession(user)).catch(toApiError);
      res.status(204).end();
    },
  };
}
