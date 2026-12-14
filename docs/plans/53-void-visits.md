# 4.4 · Anulación de visitas (#53)

El dueño puede anular una visita de su comercio en las primeras 24 horas con un motivo. El ticket aplica RN-25, RN-02 y RN-16 y usa las tablas existentes.

## Fase 1 · Contrato y permisos

- Implementar `POST /api/v1/merchants/:merchantId/visits/:visitId/void` en la API.
- Exigir sesión, email verificado y membresía de dueño del comercio activo. El motivo de 5 a 500 caracteres coincide con la restricción de las denuncias.

## Fase 2 · Anulación atómica

- Bloquear el usuario, la visita, el comercio y su membresía antes de bloquear el sello con `FOR UPDATE`. La creación de reseñas también bloquea la visita antes del comercio.
- Rechazar visitas ya anuladas, fuera de las 24 h o con el sello consumido. La hora exacta del límite de 24 h está incluida.
- Anular visita y sello en una transacción. Conservar la visita y su día, y emitir `visit.voided` después del commit con identificadores.

## Fase 3 · Denuncia de la reseña

- Si hay una reseña, crear una denuncia a nombre del dueño en la misma transacción.
- Conservar una denuncia abierta del mismo dueño. Si ya se resolvió, reabrir la misma fila con el motivo de la anulación y limpiar los campos de resolución.
- Conservar el estado de publicación de la reseña.

## Fase 4 · Verificación

- Probar permisos, ventana de tiempo, sello consumido, motivo, rollback, denuncia y conservación del día.
- Usar dos transacciones en PostgreSQL desechable para simular la entrega del #58 y comprobar ambos órdenes de bloqueo.
- Actualizar OpenAPI, changelog, matriz de permisos y SAD. Ejecutar pruebas, lint, chequeo de tipos y compilación con Node 26.

El historial, la interfaz de moderación y el endpoint de entrega del canje corresponden a otros tickets.
