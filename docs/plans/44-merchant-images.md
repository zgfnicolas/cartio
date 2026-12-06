# 3.3 · Imágenes del comercio (#44)

El dueño verificado de un comercio activo puede subir y reemplazar el logo y la portada. La ficha pública incluye las URLs de ambas imágenes. El ticket reutiliza el adaptador de Storage (#34), la ficha del comercio (#43) y las columnas `logo_url` y `cover_url`.

## Fase 1 · Subida firmada

- Validar el tipo de imagen (`logo` o `cover`) y el formato declarado (`image/jpeg`, `image/png` o `image/webp`).
- Exigir sesión, membresía de dueño y email verificado. Aplicar la cuota de subidas de la cuenta.
- Firmar una ruta `merchants/<id>/<kind>/<uuid>.<ext>` con el adaptador existente.

## Fase 2 · Confirmación y reemplazo

- Comprobar que la ruta pertenezca al comercio y a la imagen solicitada. Validar en Storage la existencia, el tipo y el tamaño de hasta 2 MB según RN-17 antes de abrir la transacción.
- Volver a comprobar los permisos dentro de la transacción y guardar la ruta en el campo respectivo.
- Limpiar de forma manual los objetos reemplazados y las subidas sin confirmar con el procedimiento de despliegue.

## Fase 3 · Ficha pública

- Devolver `logoUrl` y `coverUrl` en la ficha con las URLs que construye el adaptador o `null` cuando no estén disponibles.
- Mantener las restricciones de comercios activos y documentar el contrato en OpenAPI.

## Fase 4 · Verificación y documentación

- Probar permisos, validación, publicación, reemplazos, manejo de fallos y confirmaciones concurrentes.
- Actualizar el modelo de datos, la arquitectura, el changelog y el procedimiento de limpieza.
- Ejecutar `npm test`, `npm run lint`, `npm run typecheck` y `npm run build`.
