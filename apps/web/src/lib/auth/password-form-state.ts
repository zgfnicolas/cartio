// Estado de los formularios de contraseña (#310). Vive aparte de `password-actions.ts` porque un
// archivo `'use server'` solo puede exportar funciones async.

/** Por qué falló un envío: el código de la API (o uno de la web) y su status HTTP. */
export type PasswordActionFailure = { status: 'error'; code: string; httpStatus: number };

export type ForgotPasswordState =
  | { status: 'idle' }
  /** La API aceptó el pedido; `message` es el mismo exista o no la cuenta (HU-23). */
  | { status: 'sent'; message: string }
  | PasswordActionFailure;

export type SetPasswordState =
  | { status: 'idle' }
  /** `email` solo viene al verificar una cuenta nueva (RN-22, #434): la web inicia sesión con él. */
  | { status: 'done'; email?: string }
  | PasswordActionFailure;

/**
 * Qué enlace del mail se está usando. El servidor elige la ruta de la API a partir de este valor
 * cerrado: el navegador nunca manda una ruta.
 */
export type SetPasswordKind = 'password_recovery' | 'email_verification';

export const initialForgotPasswordState: ForgotPasswordState = { status: 'idle' };
export const initialSetPasswordState: SetPasswordState = { status: 'idle' };
