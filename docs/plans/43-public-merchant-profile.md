# Plan del #43 · Ficha pública y perfil del comercio

Rama `feat/43-ficha-publica-y-perfil-del-comercio` desde `develop`.

1. Agregar los contratos de `GET /api/v1/merchants/:slug` y `PATCH /api/v1/merchants/:merchantId` a `packages/shared` y OpenAPI. Usar las listas cerradas de servicios y medios de pago de `docs/data_model.md`.
2. Exponer la ficha de un comercio activo sin sesión, por slug, con sus horarios en `HH:mm`. Devuelve `404` para los comercios desactivados o inexistentes (RN-24).
3. Permitir editar al dueño verificado. Usar los middlewares de sesión y membresía existentes y bloquear en orden el usuario, el comercio y la membresía antes de escribir. El `PATCH` conserva los datos omitidos y admite el borrado explícito con `null` en textos opcionales, `{}` en redes y `[]` en listas. Los enlaces de las redes usan HTTP o HTTPS. Las imágenes se incorporan en el #44.
4. Probar lectura pública, validación, edición, permisos, datos conservados y revalidación si cambia un permiso entre el middleware y la escritura. Actualizar la documentación y el changelog. El cambio usa el esquema existente.
