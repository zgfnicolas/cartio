# Plan: middlewares de permisos

Fecha: 2026-12-04 · Issue: #39 (spec #15) · Rama: `feat/39-middlewares-de-permisos` · Estado: Implementado, pendiente de revisión

## Contexto

El ticket define los controles transversales que van a reutilizar registro (#35), login (#36) y recuperación (#38). El issue amplió el alcance al núcleo mínimo de autenticación: hashing de contraseñas, firma y verificación del access token, y middlewares de permisos. `develop` ya incluye la infraestructura de integración de #33; esta rama parte de `origin/develop` actualizado.

Las reglas ya están documentadas en `docs/roles.md`, `docs/business_rules.md` y `docs/sad.md`. El trabajo debe hacerlas cumplir sin agregar endpoints ni cambiar el modelo de datos.

## Criterios del issue

- `requireVerified`, `requireRole` y `requireMembership` para `owner` o `staff`; la membresía se consulta en cada pedido.
- Respuestas 401, 403 y 404 conforme a `docs/roles.md` y `docs/sad.md`.
- Tests para RN-22 y RN-27.
- Núcleo reutilizable de hashing Argon2id y firma/verificación de access tokens.

## Alcance

- Implementar hashing y verificación asíncronos con el `argon2` que ya usa `apps/api`, en modo Argon2id y con los parámetros mínimos del proyecto. El hash nunca se devuelve ni se registra.
- Implementar emisión y validación de access JWT de 15 minutos con `jose`, HS256 en allowlist, `typ: at+jwt`, `iss`, `aud`, `sub`, `iat`, `exp`, `jti`, rol global y estado de verificación. La clave proviene de `JWT_SECRET`; nunca se usa una clave por defecto.
- Agregar tipos explícitos para el principal autenticado en Express. `requireAuth` valida el token, carga el estado vigente de la cuenta y rechaza cuentas inexistentes o dadas de baja.
- Implementar `requireVerified`, `requireRole` y `requireMembership` como middleware de ruta. La membresía se resuelve con el `merchantId` del path, se consulta en cada pedido y se comprueba que el comercio esté activo. La identidad del comercio nunca sale del body.
- Mantener las lecturas de base detrás de servicios/repositorios; los middlewares reciben dependencias tipadas y no importan Drizzle. La falla al consultar la base niega el acceso y se traduce al error de servicio no disponible definido por la API.
- Usar los middlewares en rutas de prueba aisladas con Supertest, sin agregar rutas de producto a `app.ts`.
- Alinear `apps/api/test/support/test-session.ts` de #33 con los claims y la configuración de test definitivos.

## Fuera de alcance

- Endpoints de registro, login, refresh, logout, verificación o recuperación; los implementan #35, #36 y #38.
- Ciclo de vida y rotación del refresh token, cookies, CSRF y límites de login.
- Reglas de producto para crear o transferir membresías, editar comercios o administrar usuarios. En este ticket RN-27 se prueba en los controles de acceso: un admin no pasa como cliente ni como miembro de comercio, incluso si aparece una fila inconsistente.
- Cambios de esquema o migraciones. Si la implementación revela que hacen falta, se detiene y se presenta el cambio por separado.

## Diseño propuesto

1. **Credenciales:** `src/lib/password-hasher.ts` expone `hashPassword` y `verifyPassword` sobre Argon2id. `src/lib/access-token.ts` expone emisión/verificación con configuración inyectada y validación Zod de claims.
2. **Principal:** `requireAuth` extrae únicamente `Authorization: Bearer`, verifica el JWT y consulta el usuario vigente. Adjunta a `req.user` un principal tipado con `id`, rol global y estado de verificación vigente. No acepta roles ni estado de verificación del body.
3. **Permisos:** `src/middlewares/authorization.ts` implementa las tres políticas declarativas. `requireRole` devuelve 403 ante rol global insuficiente. `requireVerified` devuelve 403 ante email no verificado (RN-22). `requireMembership` devuelve 404 si no hay membresía o el comercio no está disponible, 403 si la membresía existe pero su rol no alcanza, y prohíbe el acceso de administradores a operaciones de comercio (RN-27).
4. **Dependencias:** middleware y servicios se conectan mediante fábricas y callbacks tipados. La verificación de usuario activo y la lectura de membresía se resuelven fuera de Express; el composition root inyecta las implementaciones. No se agrega un router vacío ni se altera la estructura por módulos.
5. **Errores:** credencial ausente, inválida, expirada o cuenta dada de baja → 401; autenticado con rol insuficiente o email sin verificar → 403; comercio/membresía ajenos o inexistentes → 404; dependencia de datos caída → 503. Todas las respuestas usan `ApiError` y el middleware RFC 9457 existente.

## Archivos previstos

- `apps/api/src/lib/password-hasher.ts` y sus tests.
- `apps/api/src/lib/access-token.ts` y sus tests.
- `apps/api/src/middlewares/authentication.ts`, `authorization.ts`, tipos Express y tests HTTP.
- `apps/api/src/config/env.ts` y tests para cargar/validar `JWT_SECRET`; `apps/api/.env.example` y README para generar la clave local.
- `apps/api/src/server.ts` y `apps/api/src/app.ts` solo para inyectar dependencias, sin montar endpoints de auth.
- `apps/api/test/support/test-session.ts` y `apps/api/test/integration/authorization.test.ts` para las pruebas contra PostgreSQL.
- `apps/api/package.json`, `package-lock.json` y `docs/stack.md` para `jose` con versión exacta aprobada.
- `docs/roles.md`/`docs/sad.md` si se precisa aclarar el contrato de denegación; `CHANGELOG.md` y este plan.

## Dependencias

- `argon2@0.45.2` ya está instalado y autorizado en `apps/api`.
- Incorporar `jose` según la fila de `docs/stack.md` (6.2.x, fijando versión exacta al implementar y verificando la política de antigüedad). La modificación de dependencias requiere confirmación explícita antes de instalar.
- No agregar otras dependencias ni modificar `allowScripts` salvo que la instalación de la versión aprobada lo exija; en ese caso se revisa primero su script y se solicita aprobación.

## Pruebas previstas

- **Hash:** hash Argon2id verificable; contraseña incorrecta no valida; dos llamadas no producen el mismo hash; nunca se filtra la contraseña o el hash en errores/logs.
- **JWT:** token válido; rechazo de token malformado, expirado, firma incorrecta, `alg` no permitido, `typ`, issuer o audience incorrectos y claims incompletos o con rol inválido.
- **Autenticación:** sin Bearer, token inválido/expirado y usuario dado de baja → 401; falla de la consulta → rechazo cerrado, sin continuar como autenticado.
- **Permisos:** rol correcto permite; rol global incorrecto → 403; email sin verificar → 403 y verificado → permite (RN-22).
- **Membresía:** el rol requerido permite; sin membresía o comercio inactivo → 404; membresía existente con rol insuficiente → 403; cambio o baja de membresía entre pedidos se refleja en el siguiente (consulta por pedido); el comercio se toma del path, no del body.
- **RN-27:** el admin puede pasar una política `requireRole('admin')`, pero no puede pasar como cliente ni acceder como `owner`/`staff`, aun ante una fila de membresía inconsistente.
- Suite de integración serializada y aislada con Testcontainers de #33; fixtures válidos; ningún test contra `.env` o la base local.

## Verificación y documentación

- `npm test`, `npm run lint`, `npm run typecheck` y `npm run build`.
- Actualizar la documentación del contrato de errores y permisos si la implementación precisa una aclaración, además de `docs/stack.md`, `.env.example`, README y `CHANGELOG.md` por la nueva configuración/dependencia.
- No correr seed ni migraciones; no cambiar CI, Docker ni archivos de otros tickets.
- Antes del PR, correr `/evaluate` y resolver o justificar los hallazgos.

## Estado

- [x] Issue #39 leído; alcance ampliado de autenticación incorporado al plan.
- [x] Rama creada desde `origin/develop` actualizado.
- [x] Plan aprobado por la persona usuaria.
- [x] Implementación y verificación.

La implementación empieza únicamente después de la revisión y aprobación de este plan. Commit, push y PR requieren confirmación por separado.
