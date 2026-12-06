# Plan · #45 — 3.4 · Horarios y "abierto ahora"

Issue: #45 · Spec: #16 · Rama: `feat/45-horarios-y-abierto-ahora` (desde `origin/develop`) · PR hacia `develop` con `Closes #45`.

## Qué pide el ticket

- Franjas por día, con nocturnas (20:00–02:00) y 24 h (00:00–00:00).
- Se rechazan las superpuestas, también con la nocturna del día anterior.
- "Abierto ahora" en hora de Argentina (RN-40, RN-41); sin horarios nunca está abierto.
- Tests unitarios con reloj fijo y tests de integración.

Historia del spec (#11 y #12 del spec 3): el dueño carga sus horarios y la ficha dice correctamente si está abierto.

## Lo que ya existe (no se rehace)

- **Tabla `opening_hours`** con la semántica de RN-41 (`day_of_week` 0–6, `time` en hora de Argentina, check de 24 h). **No hay migraciones.**
- **`openingHoursSchema`** en `packages/shared/src/merchants.ts` (HH:mm, distintas salvo 00:00–00:00).
- **Validación de superposición `hasNoOverlaps`** en `packages/shared/src/admin-merchants.ts` (#42): ya contempla la nocturna que pasa la medianoche, incluso de sábado a domingo. Hoy la usa solo el alta.
- **La ficha pública** `GET /api/v1/merchants/:slug` ya devuelve `openingHours` ordenados, y el módulo tiene el patrón de dueño: `authenticate` + `requireMembership(['owner'])` + `requireVerified()`, con 404 para otro comercio o comercio desactivado y bloqueo `FOR UPDATE` en la transacción (#43, #44).
- **`BUSINESS_TZ`** está documentada en `.env.example` y en `docs/sad.md`, pero **`env.ts` todavía no la lee**: este ticket la incorpora de verdad.
- No hay consumidores de la API en la web todavía: agregar un campo requerido a la respuesta no rompe a nadie.

## Decisiones a confirmar

1. **La edición es un reemplazo total:** `PUT /api/v1/merchants/:merchantId/hours` con `{ openingHours: [...] }` reemplaza la semana completa en una transacción (borrar e insertar). La validación de superposición es sobre el conjunto, así que editar franja por franja complica todo sin ganar nada. Responde `200` con el perfil completo actualizado (el mismo esquema de la ficha), como hace el `PATCH` del perfil.
2. **Se permite la lista vacía:** `PUT` con `[]` deja al comercio sin horarios, y entonces nunca figura abierto (RN-41 habla de ese estado). El alta del admin sigue exigiendo al menos una franja (RN-20); eso no cambia.
3. **`openNow` es un campo nuevo requerido de la ficha** (`merchantProfileResponseSchema`), calculado por el servidor en cada respuesta: lo ven el público y el dueño con el mismo criterio, y el listado con filtro "abierto ahora" (#47) reutiliza la misma regla después.
4. **La superposición se rechaza con `400 validation_failed`** por el refine de Zod, igual que en el alta: sin código de error específico.
5. **`BUSINESS_TZ` se agrega a `env.ts`** con default `America/Argentina/Buenos_Aires`, validada como zona IANA real (si no existe, la API no arranca y dice el problema). No es obligatoria en producción porque tiene default; en Render no hay que tocar nada.
6. **`hasNoOverlaps` se mueve dentro de `shared`** de `admin-merchants.ts` a `merchants.ts` para reutilizarla en el PUT. El alta queda igual; es solo mover la función.
7. **Semántica de los bordes:** abierto desde `opens_at` inclusive hasta `closes_at` exclusive. A las 02:00 en punto de una franja 20:00–02:00 ya está cerrado.
8. **Nada de caché en la ficha** en este ticket: `openNow` cambia solo con el tiempo, y la caché pública es decisión del listado (#46/#47).

## Fase 1 — Contratos, configuración y la regla pura · Estado: Terminada

- [x] `packages/shared/src/merchants.ts`:
  - mover `hasNoOverlaps` desde `admin-merchants.ts` y exportar `openingHoursListSchema` (array con el refine de superposición) para reusar en el alta y en el PUT;
  - `replaceOpeningHoursRequestSchema`: `strictObject({ openingHours: openingHoursListSchema })`;
  - `openNow: z.boolean()` en `merchantProfileResponseSchema`;
  - `admin-merchants.ts` importa la lista validada desde `merchants.ts` (sin cambio de comportamiento);
  - tests de los esquemas en `merchants.test.ts` de shared.
- [x] `apps/api/src/config/env.ts`: `BUSINESS_TZ` con default y validación IANA (`Intl.DateTimeFormat` rechaza zonas inexistentes), con sus tests.
- [x] `apps/api/src/modules/merchants/merchants-hours.rules.ts` (regla pura, sin I/O):
  - `wallClockAt(instant, timeZone)`: convierte el instante a la hora de negocio con `Intl.DateTimeFormat` (`hourCycle: 'h23'`, weekday) y devuelve `{ dayOfWeek, minutes }`;
  - `isOpenNow(hours, wallClock)`: mira las franjas de hoy y la parte de la nocturna de ayer que pasó la medianoche (incluido sábado → domingo); 00:00–00:00 es todo el día; sin franjas es `false`; borde inclusivo/exclusivo según la decisión 7;
  - tests unitarios con reloj fijo: medianoche exacta, apertura y cierre exactos, nocturna antes y después de las 00:00, nocturna de sábado vista el domingo, 24 h, sin horarios, y `wallClockAt` con un instante UTC conocido en `America/Argentina/Buenos_Aires` (UTC−3, sin cambio de hora de verano).
- [x] Ajuste de alcance: como la ficha ahora exige `openNow`, el servicio lo calcula desde ya y `server.ts` pasa `env.BUSINESS_TZ` (si no, la integración del #43 quedaba en rojo). El PUT queda para la Fase 2.
- [x] Verificación: 266 tests de la API y 1 salteado, 15 de shared, 31 de la web, typecheck y ESLint en verde, build en verde. Prettier solo marca `.devin/config.local.json`, que no está en git.
- Nota de entorno: hubo que correr `npm ci` (develop trajo `apps/web` con Next.js) y levantar Docker Desktop, que estaba apagado.

## Fase 2 — HTTP, persistencia e integración · Estado: Terminada

- [x] `merchants.repository.ts`: `replaceOpeningHours` dentro de la transacción con el patrón existente (`lockOwnedMerchant` `FOR UPDATE`, verificando usuario activo y verificado, comercio activo y membresía de dueño), borrar e insertar las franjas, y devolver el perfil actualizado releyendo con `findOpeningHours`.
- [x] `merchants.service.ts`: `replaceHours` (delega y devuelve `present(...)`, que ya calcula `openNow` con el reloj y la zona inyectados desde la Fase 1).
- [x] `merchants.controller.ts` y `merchants.routes.ts`: `PUT /:merchantId/hours` con la cadena `ownerOnly` y `replaceOpeningHoursRequestSchema`.
- [x] Composición: `server.ts` ya pasaba `env.BUSINESS_TZ` desde la Fase 1.
- [x] `openapi.ts`: registrado `PUT /api/v1/merchants/{merchantId}/hours` con respuestas 200/400/401/403/404; el test de `/api/docs` verifica la ruta.
- [x] `apps/api/test/integration/merchant-hours.test.ts` (Testcontainers, siguiendo `merchant-profile.test.ts`), 7 tests:
  - recorrido completo: reemplazar horarios y verlos en la ficha ordenados con `openNow` correcto según el reloj inyectado;
  - el reloj manda: al cierre exacto ya está cerrado y de madrugada abre la nocturna de ayer;
  - nocturnas y 24 h guardadas y leídas (las 24 h abren solo ese día);
  - superpuestas del mismo día, con la nocturna del día anterior y con las 24 h → `400 validation_failed`, sin tocar la base;
  - lista vacía → 200, borra las franjas anteriores y `openNow: false` siempre;
  - permisos: sin sesión 401; empleado y sin email verificado → 403; cliente sin membresía, dueño de otro comercio, comercio desactivado y admin (RN-27) → 404;
  - dos PUT seguidos dejan solo las franjas del último.
- [x] Verificación completa: 273 tests de la API y 1 salteado, 31 de la web, typecheck y ESLint en verde. Prettier solo marca `.devin/config.local.json`, que no está en git. **Me detengo acá para revisión.**

## Fase 3 — Documentación y cierre · Estado: En cierre

- [x] `docs/sad.md`: edición de horarios y cálculo de "abierto ahora" (RN-40/RN-41), con la decisión de bordes y la zona `BUSINESS_TZ` ya real en `env.ts`.
- [x] `docs/data_model.md`: bordes inclusivo/exclusivo, superposición en minutos de la semana y edición como reemplazo.
- [x] `CHANGELOG.md`: entrada del #45.
- [x] Evaluación: los subagentes de `/evaluate` no pudieron correr (cuota de uso agotada); con la aprobación del usuario se hizo una revisión manual con los checklists de los seis agentes. Resuelto: el insert de franjas arma los campos uno por uno (mass assignment) y se agregó el test de dos PUT concurrentes. `BUSINESS_TZ` ya estaba en `apps/api/.env.example`; el glosario ya tiene **Horario**. Verificación: 274 tests de la API y 1 salteado, 31 de la web, typecheck y ESLint en verde.
- [ ] Commit, push y PR con `Closes #45`, cada uno con confirmación.

## Fuera de alcance

- El listado con filtro "abierto ahora" (#47) y su caché.
- Que el admin edite horarios de un comercio (la edición del admin es otra historia del spec).
- Feriados y cierres temporales (fuera del MVP, RN-41).
- La pantalla de horarios de la web (spec de web del comercio, #86 en adelante).
