# 4.1 · Empleados del comercio (#50)

El dueño verificado de un comercio activo puede agregar, listar y quitar empleados. El ticket aplica RN-21, RN-22, RN-24, RN-27 y RNF-08 dentro del spec 4. Se apoya en `users`, `merchant_members`, los permisos del #39 y la infraestructura de integración del #33.

## Fase 1 · Contrato y permisos

- `POST /api/v1/merchants/:merchantId/staff` agrega por email.
- `GET /api/v1/merchants/:merchantId/staff` devuelve `staff` con el identificador, nombre y email de cada empleado.
- `DELETE /api/v1/merchants/:merchantId/staff/:userId` quita la membresía.
- Usar Zod en `packages/shared` y los middlewares de sesión, dueño del comercio activo y email verificado.

## Fase 2 · Alta y cuota de búsqueda

- Normalizar el email con el esquema compartido. El email de la cuenta es fijo en el MVP.
- Consumir una de las 20 búsquedas por hora antes de consultar el email. El límite es por dueño y se comparte entre sus comercios.
- Dentro de la transacción, bloquear los usuarios elegibles ordenados por UUID antes de bloquear el comercio y la membresía del dueño. Comprobar que el comercio tenga ese dueño y que esté activo.
- Devolver el mismo error para una cuenta inexistente, no verificada, dada de baja o administradora. Si ya existe la membresía, devolver 409 y conservar su rol.

## Fase 3 · Listado, baja y auditoría

- Listar solo las membresías `staff` del comercio. Quitar solo la fila del empleado para ese comercio.
- Consultar la membresía en cada pedido protegido. Conservar la cuenta, el token de sesión y las membresías de otros comercios.
- Registrar `staff.added` y `staff.removed` después del commit con identificadores.

## Fase 4 · Verificación y documentación

- Cubrir permisos, elegibilidad, concurrencia, cuota con reloj fijo, auditoría y revocación en el siguiente pedido con el mismo token.
- Actualizar OpenAPI, la matriz de permisos, la arquitectura y el changelog.
- Ejecutar `npm test`, `npm run lint`, `npm run typecheck` y `npm run build` con Node 26. Los tests de integración usan PostgreSQL desechable en Docker.

El ticket usa el esquema y las dependencias existentes. Las pantallas, las invitaciones y el QR quedan fuera de este alcance.
