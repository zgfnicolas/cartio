# Plan · #49 — 3.8 · Vencimiento de los sellos configurable

Issue: #49 · Spec: #16 · Rama: `feat/49-vencimiento-de-los-sellos` (desde `origin/develop`) · PR hacia `develop` con `Closes #49`.

## Qué pide el ticket

- El dueño elige el vencimiento de sus sellos entre 30 y 365 días (RN-06).
- Solo el dueño lo cambia.
- Vale para los sellos nuevos: no es retroactivo.
- Tests de los bordes 29, 30, 365 y 366.

Historia: HU-16 ("el dueño configura el vencimiento de los sellos entre 30 y 365 días; el cambio vale para los sellos nuevos").

## Lo que ya existe (no se rehace)

- **Tabla `stamp_programs`** (`merchant_id` PK, `expiration_days` default 180, `updated_at`) con `CHECK expiration_days BETWEEN 30 AND 365`. **No hay migraciones.**
- **`stamps.expires_at`** se guarda al crear cada sello (`created_at` + `expiration_days` del programa en ese momento) y no cambia si el programa cambia (`docs/data_model.md`). Por eso el cambio es naturalmente no retroactivo: alcanza con no tocar `stamps`.
- **El alta del admin (#42)** crea el programa con 180 días, y el detalle del admin (#48) ya lo muestra como `stampExpirationDays`, con 180 si falta la fila.
- **El patrón de rutas del dueño**: `authenticate` + `requireMembership(['owner'])` + `requireVerified()`. Un empleado recibe 403; quien no es miembro, un admin o un comercio desactivado reciben 404 (#43, #45, `merchants-metrics`).
- **`docs/roles.md`** ya dice que "gestionar el vencimiento de los sellos" es solo del dueño. No cambia.
- La creación de sellos es de la spec 4 (#50 en adelante): **hoy no existe código que cree sellos**.

## Decisiones a confirmar

1. **Dónde va el código:** en un módulo nuevo `apps/api/src/modules/stamps/`, en `stamps-program.{routes,controller,service,repository}.ts`. `stamps` ya figura en la lista de módulos de `AGENTS.md` y `docs/sad.md`, y el programa de sellos es de ese dominio (tabla en `loyalty.ts`). La spec 4 suma ahí `stamps.*.ts`. La alternativa es `merchants-stamp-program.*` dentro de `merchants`, como `merchants-metrics`, pero eso después habría que moverlo.
2. **Rutas:**
   - `GET /api/v1/merchants/:merchantId/stamp-program` → `200 { expirationDays, updatedAt }`, para que el panel muestre el valor actual.
   - `PUT /api/v1/merchants/:merchantId/stamp-program` con `{ expirationDays }` → `200` con el mismo cuerpo.
   - Las dos con la cadena del dueño y `Cache-Control: no-store` (datos privados, como las métricas).
3. **Validación:** `expirationDays` entero entre 30 y 365 con Zod en `shared` (`z.int().min(30).max(365)`), objeto estricto. 29, 366, decimales, strings y campos de más → `400 validation_failed`. El `CHECK` de la base queda como segunda barrera.
4. **Escritura atómica sin lock:** un solo `INSERT … ON CONFLICT (merchant_id) DO UPDATE` condicionado a que en ese momento el usuario sea dueño vigente y verificado de un comercio activo. Si la condición no se cumple (por ejemplo, lo transfirieron o desactivaron entre el middleware y la escritura) → 404. El upsert cubre comercios sin fila de programa (los creados fuera del alta, como los fixtures o el seed). Sin fila, el `GET` devuelve 180, el default de RN-06, igual que el detalle del admin.
5. **"Vale para los sellos nuevos":** como todavía no hay creación de sellos, se prueba de dos formas:
   - un test de integración inserta un sello con su `expires_at`, cambia el programa y verifica que el sello no cambió;
   - una regla pura `stampExpiresAt(createdAt, expirationDays)` en `stamps.rules.ts`, con sus tests, que es el contrato que va a usar la creación de sellos de la spec 4. **Si preferís no adelantar código de la spec 4, la saco** y queda solo el test de no retroactividad.
6. **Sin evento de auditoría:** no lo pide el ticket ni RN-06. El cambio queda en `updated_at`.

## Fase 1 — Contratos, regla y servicio · Estado: Terminada

- [x] `packages/shared/src/stamps.ts` (y `index.ts`): `stampExpirationDaysSchema`, `updateStampProgramRequestSchema` y `stampProgramResponseSchema`, con tests de los bordes 29, 30, 365 y 366, decimales y campos de más.
- [x] `apps/api/src/modules/stamps/stamps.rules.ts`: `stampExpiresAt` con tests (decisión 5).
- [x] `stamps-program.service.ts` con su test unitario usando un repositorio falso: lectura con default 180, escritura y 404 si no es dueño vigente.
- [x] Verificación: tests, typecheck y lint. 

## Fase 2 — HTTP, persistencia e integración · Estado: Terminada

- [x] `stamps-program.repository.ts` (lectura y upsert condicionado), `controller` y `routes`.
- [x] Composición en `app.ts` y `server.ts`; registro de las dos rutas en `openapi.ts`, verificado por el test de `/api/docs`.
- [x] `apps/api/test/integration/stamp-program.test.ts` con Testcontainers:
  - recorrido: `GET` 180 por defecto, `PUT` 30 y 365 → 200 y el `GET` los refleja;
  - bordes en HTTP: 29 y 366 → 400 sin tocar la base;
  - no retroactivo: un sello existente conserva su `expires_at`;
  - permisos: sin sesión 401; empleado y dueño sin verificar 403; cliente, dueño de otro comercio, comercio desactivado y admin 404;
  - `Cache-Control: no-store` en las respuestas.
- [x] Verificación completa: `npm test`, typecheck, lint y build. 

## Fase 3 — Documentación y cierre · Estado: Pendiente del commit

- [x] `docs/sad.md`: sección del programa de sellos (rutas, upsert condicionado, no retroactividad).
- [x] `CHANGELOG.md`: entrada del #49.
- [x] Revisión manual con los checklists de `/evaluate` (la cuota de los subagentes sigue agotada).
- [ ] Commit, push y PR con `Closes #49`, cada uno con confirmación.

## Fuera de alcance

- Crear, listar o vencer sellos (spec 4).
- Recompensas (spec 5), aunque HU-16 las nombra junto al vencimiento.
- Que el admin edite el vencimiento: `docs/roles.md` lo da solo al dueño.
- Pantallas de la web (spec 11).
