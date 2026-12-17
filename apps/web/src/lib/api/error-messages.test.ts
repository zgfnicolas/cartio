import { describe, expect, it } from 'vitest';

import { errorMessage } from './error-messages';

const knownMessages = [
  ['validation_failed', 'Revisá los datos y probá de nuevo'],
  ['payload_too_large', 'Lo que querés enviar es demasiado grande'],
  ['internal_error', 'Algo salió mal de nuestro lado. Probá de nuevo en un momento'],
  ['not_found', 'No encontramos lo que buscás'],
  ['rate_limited', 'Hiciste demasiados intentos. Esperá un momento y probá de nuevo'],
  ['unauthenticated', 'Iniciá sesión para continuar'],
  ['forbidden', 'No tenés permiso para hacer esto'],
  [
    'forbidden_origin',
    'No pudimos validar tu pedido. Abrí Cartio desde su dirección oficial y probá de nuevo',
  ],
  [
    'proxy_required',
    'No pudimos validar tu pedido. Abrí Cartio desde su dirección oficial y probá de nuevo',
  ],
  ['service_unavailable', 'El servicio no está disponible. Probá de nuevo en un momento'],
  ['sessions_not_configured', 'No se puede iniciar sesión en este momento. Probá más tarde'],
  ['demo_account_unavailable', 'Esta cuenta de demo no está disponible en este entorno'],
  [
    'onboarding_unavailable',
    'El formulario para sumar comercios no está disponible en este momento',
  ],
  ['invalid_credentials', 'El email o la contraseña no son correctos'],
  ['invalid_email_verification', 'El enlace de verificación no es válido o venció'],
  ['invalid_password_recovery', 'El enlace para definir la contraseña no es válido o venció'],
  ['incorrect_password', 'La contraseña no es correcta'],
  ['merchant_owner', 'No podés darte de baja mientras tu comercio no se transfiera a otra persona'],
  ['invalid_image', 'La imagen tiene que ser JPG, PNG o WebP de 2 MB como máximo'],
  ['unsupported_image_type', 'La imagen tiene que ser JPG, PNG o WebP'],
  ['invalid_photo_path', 'No pudimos usar esa foto. Subila de nuevo'],
  ['storage_unavailable', 'El servicio de imágenes no responde. Probá de nuevo en un momento'],
  ['storage_not_configured', 'La carga de imágenes no está disponible'],
  ['merchant_type_unavailable', 'Ese tipo de comercio no está disponible. Elegí otro'],
  [
    'merchant_slug_conflict',
    'No pudimos asignarle una dirección única al comercio. Probá de nuevo',
  ],
  ['owner_unavailable', 'La cuenta del dueño no está disponible. Usá otro email'],
  ['admin_cannot_own_merchant', 'Una cuenta administradora no puede ser dueña de un comercio'],
  ['checkout_unavailable', 'El servicio de QR no está disponible'],
  ['invalid_qr', 'Ese QR ya no sirve. Pedile a la caja uno nuevo'],
  ['qr_used', 'Ese QR ya se usó. Pedile a la caja uno nuevo'],
  ['inaccurate_location', 'Activá la ubicación precisa para confirmar que estás en el comercio'],
  ['outside_geofence', 'Tenés que estar a 150 metros o menos del comercio para sumar el sello'],
  ['already_visited_today', 'Ya sumaste el sello de hoy en este comercio'],
  ['member_cannot_earn', 'Un miembro del comercio no puede sumar sellos en su propio comercio'],
  ['idempotency_conflict', 'No pudimos procesar este pedido. Probá de nuevo'],
  ['merchant_inactive', 'Este comercio está desactivado'],
  ['reward_inactive', 'Esta recompensa no está disponible'],
  ['member_cannot_redeem', 'Un miembro del comercio no puede canjear en su propio comercio'],
  ['pending_redemption_exists', 'Ya tenés un canje pendiente en este comercio'],
  ['insufficient_stamps', 'No te alcanzan los sellos para esta recompensa'],
  ['redemption_expired', 'Este canje ya venció'],
  ['redemption_already_delivered', 'Este canje ya fue entregado'],
  ['redemption_already_cancelled', 'Este canje ya fue cancelado'],
  ['network_error', 'Sin conexión. Revisá tu conexión y probá de nuevo'],
  ['invalid_response', 'Recibimos una respuesta que no pudimos entender. Probá de nuevo'],
  ['server_waking', 'El servidor todavía se está despertando. Probá de nuevo en un momento'],
] as const;

describe('errorMessage', () => {
  it.each(knownMessages)('da el mensaje propio de %s', (code, message) => {
    // 418 no tiene genérico propio: si el code no estuviera, el mensaje sería otro.
    expect(errorMessage(code, 418)).toBe(message);
  });

  it.each([
    [400, 'No pudimos procesar el pedido. Revisá los datos'],
    [401, 'Iniciá sesión para continuar'],
    [403, 'No tenés permiso para hacer esto'],
    [404, 'No encontramos lo que buscás'],
    [409, 'No se pudo completar porque algo cambió. Actualizá y probá de nuevo'],
    [429, 'Hiciste demasiados intentos. Esperá un momento y probá de nuevo'],
    [500, 'Algo salió mal de nuestro lado. Probá de nuevo en un momento'],
    [599, 'Algo salió mal de nuestro lado. Probá de nuevo en un momento'],
    [418, 'Algo salió mal. Probá de nuevo'],
  ])('con un code desconocido usa el genérico del status %i', (status, message) => {
    expect(errorMessage('code_nuevo', status)).toBe(message);
  });

  it('no confunde una propiedad del prototipo con un code conocido', () => {
    expect(errorMessage('toString', 404)).toBe('No encontramos lo que buscás');
  });
});
