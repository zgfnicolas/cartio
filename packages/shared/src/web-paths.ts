/**
 * Rutas de la web que la API usa en los enlaces de los mails. El token viaja en el fragmento
 * (`#token=…`), nunca en el query (docs/sad.md › Mails).
 */
export const webPaths = {
  verifyEmail: '/verificar-email',
  resetPassword: '/recuperar-contrasena',
  setPassword: '/definir-contrasena',
  login: '/ingresar',
  adminNewMerchant: '/admin/comercios/nuevo',
} as const;

export type WebPath = (typeof webPaths)[keyof typeof webPaths];
