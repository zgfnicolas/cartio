# Plan del #41 · Baja del usuario

Rama `feat/41-baja-del-usuario` desde `develop`.

1. Agregar `POST /api/v1/me/deactivate` para clientes con sesión, con `currentPassword` y elección `reviews: keep | delete`. Los dueños tienen que transferir sus comercios antes de darse de baja (RN-23).
2. Confirmar la contraseña y bloquear la cuenta. Anonimizar sus datos, revocar sesiones, borrar tokens y demás datos de cuenta, vencer sellos disponibles y cancelar canjes pendientes en una transacción. Las operaciones de alta y transferencia de propiedad tienen que bloquear primero la cuenta de destino y comprobar que sigue activa, igual que la baja.
3. Conservar las reseñas o marcarlas como borradas según la elección. Recopilar las referencias del avatar y de las fotos afectadas antes de modificar los datos. Borrar los objetos con `storage.remove` después del commit. Registrar los fallos y recuperar los objetos pendientes con el procedimiento manual de `docs/deployment.md`. Se reutiliza el esquema existente.
4. Verificar permisos, confirmación, atomicidad, concurrencia, revocación y limpieza de imágenes con PostgreSQL efímero y Storage simulado. Publicar el contrato en OpenAPI y actualizar la documentación.
