'use client';

/** Códigos que emite la API en el problem+json. */
type ServerErrorCode =
  | 'validation_failed'
  | 'payload_too_large'
  | 'internal_error'
  | 'not_found'
  | 'rate_limited'
  | 'unauthenticated'
  | 'forbidden'
  | 'forbidden_origin'
  | 'proxy_required'
  | 'service_unavailable'
  | 'sessions_not_configured'
  | 'demo_account_unavailable'
  | 'shared_account'
  | 'onboarding_unavailable'
  | 'invalid_credentials'
  | 'invalid_email_verification'
  | 'invalid_password_recovery'
  | 'incorrect_password'
  | 'invalid_password'
  | 'password_unchanged'
  | 'demo_account_locked'
  | 'merchant_owner'
  | 'invalid_image'
  | 'unsupported_image_type'
  | 'invalid_photo_path'
  | 'storage_unavailable'
  | 'storage_not_configured'
  | 'merchant_type_unavailable'
  | 'merchant_slug_conflict'
  | 'owner_unavailable'
  | 'already_merchant_owner'
  | 'staff_account_unavailable'
  | 'merchant_membership_exists'
  | 'visit_already_voided'
  | 'visit_window_closed'
  | 'stamp_missing'
  | 'stamp_already_consumed'
  | 'admin_cannot_own_merchant'
  | 'checkout_unavailable'
  | 'invalid_qr'
  | 'qr_used'
  | 'inaccurate_location'
  | 'outside_geofence'
  | 'already_visited_today'
  | 'member_cannot_earn'
  | 'idempotency_conflict'
  | 'merchant_inactive'
  | 'reward_inactive'
  | 'member_cannot_redeem'
  | 'pending_redemption_exists'
  | 'insufficient_stamps'
  | 'redemption_expired'
  | 'redemption_already_delivered'
  | 'redemption_already_cancelled';

/** Códigos que arma la web cuando la API no llegó a contestar algo que se entienda. */
type ClientErrorCode = 'network_error' | 'invalid_response' | 'server_waking';

const forbidden = 'No tenés permiso para hacer esto';
const notFound = 'No encontramos lo que buscás';
const rateLimited = 'Hiciste demasiados intentos. Esperá un momento y probá de nuevo';
const unauthenticated = 'Iniciá sesión para continuar';
const serverFailed = 'Algo salió mal de nuestro lado. Probá de nuevo en un momento';
const untrustedOrigin =
  'No pudimos validar tu pedido. Abrí Cartio desde su dirección oficial y probá de nuevo';

const messagesByCode = {
  validation_failed: 'Revisá los datos y probá de nuevo',
  payload_too_large: 'Lo que querés enviar es demasiado grande',
  internal_error: serverFailed,
  not_found: notFound,
  rate_limited: rateLimited,
  unauthenticated,
  forbidden,
  forbidden_origin: untrustedOrigin,
  proxy_required: untrustedOrigin,
  service_unavailable: 'El servicio no está disponible. Probá de nuevo en un momento',
  sessions_not_configured: 'No se puede iniciar sesión en este momento. Probá más tarde',
  demo_account_unavailable: 'Esta cuenta de demo no está disponible en este entorno',
  shared_account: 'Esta cuenta de demo la comparten varias personas',
  onboarding_unavailable: 'El formulario para sumar comercios no está disponible en este momento',
  invalid_credentials: 'El email o la contraseña no son correctos',
  invalid_email_verification: 'El enlace de verificación no es válido o venció',
  invalid_password_recovery: 'El enlace para definir la contraseña no es válido o venció',
  incorrect_password: 'La contraseña no es correcta',
  invalid_password: 'La contraseña actual no es correcta',
  password_unchanged: 'Elegí una contraseña distinta de la actual',
  demo_account_locked: 'Las cuentas de demo no pueden cambiar la contraseña',
  merchant_owner: 'No podés darte de baja mientras tu comercio no se transfiera a otra persona',
  invalid_image: 'La imagen tiene que ser JPG, PNG o WebP de 2 MB como máximo',
  unsupported_image_type: 'La imagen tiene que ser JPG, PNG o WebP',
  invalid_photo_path: 'No pudimos usar esa foto. Subila de nuevo',
  storage_unavailable: 'El servicio de imágenes no responde. Probá de nuevo en un momento',
  storage_not_configured: 'La carga de imágenes no está disponible',
  merchant_type_unavailable: 'Ese tipo de comercio no está disponible. Elegí otro',
  merchant_slug_conflict: 'No pudimos asignarle una dirección única al comercio. Probá de nuevo',
  owner_unavailable: 'La cuenta del dueño no está disponible. Usá otro email',
  already_merchant_owner: 'Esta cuenta ya es dueña del comercio',
  admin_cannot_own_merchant: 'Una cuenta administradora no puede ser dueña de un comercio',
  staff_account_unavailable: 'No hay una cuenta verificada con ese email',
  merchant_membership_exists: 'Esta cuenta ya es miembro del comercio',
  visit_already_voided: 'Esta visita ya está anulada',
  visit_window_closed: 'Solo podés anular visitas de las últimas 24 horas',
  stamp_missing: 'No encontramos el sello de esta visita',
  stamp_already_consumed: 'El sello de esta visita ya se usó en un canje',
  checkout_unavailable: 'El servicio de QR no está disponible',
  invalid_qr: 'Ese QR ya no sirve. Pedile a la caja uno nuevo',
  qr_used: 'Ese QR ya se usó. Pedile a la caja uno nuevo',
  inaccurate_location: 'Activá la ubicación precisa para confirmar que estás en el comercio',
  outside_geofence: 'Tenés que estar a 150 metros o menos del comercio para sumar el sello',
  already_visited_today: 'Ya sumaste el sello de hoy en este comercio',
  member_cannot_earn: 'Un miembro del comercio no puede sumar sellos en su propio comercio',
  idempotency_conflict: 'No pudimos procesar este pedido. Probá de nuevo',
  merchant_inactive: 'Este comercio está desactivado',
  reward_inactive: 'Esta recompensa no está disponible',
  member_cannot_redeem: 'Un miembro del comercio no puede canjear en su propio comercio',
  pending_redemption_exists: 'Ya tenés un canje pendiente en este comercio',
  insufficient_stamps: 'No te alcanzan los sellos para esta recompensa',
  redemption_expired: 'Este canje ya venció',
  redemption_already_delivered: 'Este canje ya fue entregado',
  redemption_already_cancelled: 'Este canje ya fue cancelado',
  network_error: 'Sin conexión. Revisá tu conexión y probá de nuevo',
  invalid_response: 'Recibimos una respuesta que no pudimos entender. Probá de nuevo',
  server_waking: 'El servidor todavía se está despertando. Probá de nuevo en un momento',
} satisfies Record<ServerErrorCode | ClientErrorCode, string>;

const messagesByStatus: Partial<Record<number, string>> = {
  400: 'No pudimos procesar el pedido. Revisá los datos',
  401: unauthenticated,
  403: forbidden,
  404: notFound,
  409: 'No se pudo completar porque algo cambió. Actualizá y probá de nuevo',
  429: rateLimited,
};

// `hasOwn`: un `code` como "toString" no tiene que encontrar nada en el prototipo.
const isKnownCode = (code: string): code is keyof typeof messagesByCode =>
  Object.hasOwn(messagesByCode, code);

/**
 * Mensaje en español para mostrar a la persona. Un `code` desconocido cae en el genérico de su
 * status; nunca se usa el `title` de la API.
 */
export function errorMessage(code: string, status: number): string {
  if (isKnownCode(code)) return messagesByCode[code];
  if (status >= 500) return serverFailed;
  return messagesByStatus[status] ?? 'Algo salió mal. Probá de nuevo';
}
