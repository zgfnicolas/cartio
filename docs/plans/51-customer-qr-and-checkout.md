# 4.2 · QR del cliente y confirmación en caja (#51)

El cliente muestra su QR y un miembro autorizado del comercio confirma la visita en caja. Se reutilizan `qr_tokens`, `visits`, `stamps`, `stamp_programs` e `idempotency_keys`.

## Fase 1 · Emisión

- Agregar los contratos Zod en `packages/shared`.
- Emitir un QR firmado de 60 s para clientes verificados mediante `POST /api/v1/me/qr`. Usar `QR_TOKEN_SECRET` y almacenar el `jti`. La pantalla puede renovar el QR cada 30 s.

## Fase 2 · Vista previa

- Exigir membresía verificada en el comercio activo para `POST /api/v1/merchants/:merchantId/visits/preview`.
- Validar el QR y devolver solo el nombre de pila. La vista previa conserva disponible el token para confirmar.

## Fase 3 · Confirmación

- Revalidar el cliente y la caja en PostgreSQL. Aplicar RN-08 a cualquier miembro del comercio.
- Consumir el token y registrar la visita y el sello en una sola transacción. Aplicar RN-02 con `BUSINESS_TZ` y usar el plazo de `stamp_programs` según RN-06.
- Guardar la respuesta de `POST /api/v1/merchants/:merchantId/visits` para los reintentos con `Idempotency-Key`. Responder `422` si cambia el cuerpo. Auditar después del commit.

## Fase 4 · Verificación

- Probar con reloj fijo, PostgreSQL desechable, confirmaciones simultáneas, rechazos por permisos y rollback.
- Actualizar OpenAPI, el SAD y el changelog y ejecutar las verificaciones de Cartio con Node 26.

El alcance incluye la API del QR del cliente. La pantalla y el QR del comercio con geocerca se cubren en otros tickets.
