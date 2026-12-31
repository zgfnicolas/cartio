'use server';

// Server Actions de los formularios de contraseña (#310, ADR 0014): pedir el enlace de
// recuperación y definir la contraseña con el token del mail (recuperación, bienvenida del dueño y
// verificación del email). Son públicos: los autoriza el token del mail, no una sesión, así que el
// servidor de Next no necesita el access token (ADR 0004). Validan con los esquemas de
// `@cartio/shared` y llaman a la API desde el servidor con `X-Proxy-Secret` y la IP del cliente.
// Un archivo `'use server'` solo exporta funciones async: el estado vive en `password-form-state.ts`.

import {
  forgotPasswordRequestSchema,
  forgotPasswordResponseSchema,
  resetPasswordRequestSchema,
  verifyEmailRequestSchema,
  verifyEmailResponseSchema,
} from '@cartio/shared';

import { cookies } from 'next/headers';

import { clientIp } from '@/lib/api/client-ip';
import {
  serverApiPost,
  SERVER_API_WRITE_TIMEOUT_MS,
  type ServerApiParser,
  type ServerApiPostResult,
} from '@/lib/api/server-api';
import { sessionIndicatorCookieName } from '@/lib/auth/route-protection';

import type {
  ForgotPasswordState,
  PasswordActionFailure,
  SetPasswordKind,
  SetPasswordState,
} from '@/lib/auth/password-form-state';

/** Ruta de la API de cada enlace del mail. La elige el servidor, nunca el navegador. */
const setPasswordPaths: Record<SetPasswordKind, string> = {
  password_recovery: '/auth/reset-password',
  email_verification: '/auth/verify-email',
};

const isSetPasswordKind = (value: string): value is SetPasswordKind =>
  Object.hasOwn(setPasswordPaths, value);

/** `reset-password` contesta 204 sin cuerpo. */
const noContent: ServerApiParser<undefined> = {
  safeParse: () => ({ success: true, data: undefined }),
};

const invalid: PasswordActionFailure = {
  status: 'error',
  code: 'validation_failed',
  httpStatus: 400,
};

function read(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

/** Un pedido que no llegó a la API (dormida, caída, sin `API_ORIGIN`) se avisa como arranque en frío. */
function failure(
  result: Exclude<ServerApiPostResult<unknown>, { status: 'ok' }>,
): PasswordActionFailure {
  if (result.status === 'unavailable') {
    return { status: 'error', code: 'server_waking', httpStatus: 503 };
  }
  return { status: 'error', code: result.code ?? 'http_error', httpStatus: result.httpStatus };
}

/**
 * Guardar la contraseña cierra todas las sesiones (RN-20, RN-22). La API borraba las cookies con
 * su `Set-Cookie`, pero esa respuesta ahora llega a este servidor: se borran acá, con los mismos
 * atributos que usa la API (`apps/api/src/modules/auth/auth-cookie.ts`).
 */
async function clearSessionCookies(): Promise<void> {
  const jar = await cookies();
  jar.set(sessionIndicatorCookieName, '', {
    maxAge: 0,
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
  });
  jar.set('__Secure-refresh', '', {
    maxAge: 0,
    path: '/api/v1/auth',
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
  });
}

/** Pide el enlace de recuperación (`POST /auth/forgot-password`, HU-23, RN-22). */
export async function requestPasswordRecovery(
  _previous: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const parsed = forgotPasswordRequestSchema.safeParse({ email: read(formData, 'email') });
  if (!parsed.success) return invalid;

  const result = await serverApiPost(
    '/auth/forgot-password',
    parsed.data,
    forgotPasswordResponseSchema,
    { forwardedFor: await clientIp(), timeoutMs: SERVER_API_WRITE_TIMEOUT_MS },
  );
  return result.status === 'ok'
    ? { status: 'sent', message: result.data.message }
    : failure(result);
}

/**
 * Define la contraseña con el token del mail: recuperación (`reset-password`) o bienvenida y
 * verificación del email (`verify-email`). La confirmación solo existe en la web: se compara acá y
 * no viaja a la API.
 */
export async function setPassword(
  _previous: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  const kind = read(formData, 'kind');
  if (!isSetPasswordKind(kind)) return invalid;

  const newPassword = read(formData, 'newPassword');
  if (newPassword !== read(formData, 'confirmation')) return invalid;

  const schema =
    kind === 'password_recovery' ? resetPasswordRequestSchema : verifyEmailRequestSchema;
  const parsed = schema.safeParse({ token: read(formData, 'token'), newPassword });
  if (!parsed.success) return invalid;

  const options = { forwardedFor: await clientIp(), timeoutMs: SERVER_API_WRITE_TIMEOUT_MS };
  if (kind === 'email_verification') {
    // RN-22, #434: verificar devuelve el email para que el navegador inicie sesión con él.
    const verified = await serverApiPost(
      setPasswordPaths[kind],
      parsed.data,
      verifyEmailResponseSchema,
      options,
    );
    if (verified.status !== 'ok') return failure(verified);
    await clearSessionCookies();
    return { status: 'done', email: verified.data.email };
  }

  const result = await serverApiPost(setPasswordPaths[kind], parsed.data, noContent, options);
  if (result.status !== 'ok') return failure(result);

  await clearSessionCookies();
  return { status: 'done' };
}
