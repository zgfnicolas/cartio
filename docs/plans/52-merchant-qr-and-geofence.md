# 4.3 · QR del comercio y geocerca (#52)

La caja muestra el QR del comercio y el cliente lo escanea cerca del mostrador. El ticket reutiliza el registro de visitas del #51, el esquema de fidelización y la ubicación del comercio.

## Fase 1 · Emisión y estado

- Firmar el QR del comercio con `QR_TOKEN_SECRET` y registrar el `jti` y el emisor. Vence a los 60 s y la caja puede renovarlo cada 30 s.
- Exigir sesión, email verificado y membresía en el comercio activo. La persona que lo emitió puede consultar su estado por `jti` cada 2 s.
- Devolver pendiente, vencido o usado. Para el QR usado, mostrar el nombre de pila.

## Fase 2 · Escaneo y geocerca

- Validar el token y la ubicación del cuerpo con Zod. Limitar a 10 intentos por minuto por cliente.
- Rechazar una precisión peor que 100 m. Medir hasta 150 m inclusive con `ST_DWithin` sobre `geography` y parámetros en orden longitud, latitud.
- Usar las coordenadas para PostGIS sin persistirlas ni registrarlas.

## Fase 3 · Visita y sello

- Comprobar el tipo y comercio del QR, el emisor vigente y que el cliente pueda sumar en ese comercio.
- Reutilizar consumo, visita y sello en una sola transacción. Guardar `customer_scans`, el día de negocio y el vencimiento vigente.
- Conservar solo una huella autenticada del cuerpo y la respuesta para la idempotencia. Limpiar al emitir los QR vencidos y sin uso del comercio.

## Fase 4 · Verificación

- Probar en PostgreSQL y PostGIS los puntos a 149 y 151 m, el borde de precisión, el estado, la purga, los permisos, la concurrencia, la cuota y la privacidad de los logs.
- Actualizar OpenAPI, el SAD, la matriz de permisos y el changelog. Ejecutar pruebas, lint, chequeo de tipos y compilación con Node 26.

El ticket cubre la API y usa el esquema existente. La interfaz y el permiso de ubicación corresponden a la web.
