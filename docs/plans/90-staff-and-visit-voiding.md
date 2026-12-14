# Plan del #90 · Panel: empleados y anulación de visitas

Rama: `feat/90-panel-empleados-y-anulacion-de-visitas`. Base: `develop`.

Implementa HU-17 (`14b-panel-empleados-desktop`) y HU-25 (`14d-panel-metricas-desktop`, parte de visitas) de [`docs/screens.md`](../screens.md). Manda el artefacto en pantallas, textos y estados; `docs/design.md`, en tokens y componentes.

## Lo que falta en la API para seguir el diseño

Hoy la API alcanza para agregar, listar y quitar empleados y para anular una visita, pero no trae todo lo que muestran los tableros:

| Tablero pide | Hoy | Cambio |
| --- | --- | --- |
| Columna "Desde" de cada empleado | `merchantStaffMemberSchema` no tiene fecha | Sumar `since` (de `merchant_members.created_at`) |
| "Te quedan 17" búsquedas | La cuota (`consumeStaffLookup`) no se expone | Sumar `lookupsRemaining` al listado, que no consume cuota; la web lo vuelve a pedir después de cada intento |
| Cliente "Sofía R.", Método "QR del cliente · Carla I.", Estado ("Con reseña", "Sello en el cartón", "Sello canjeado", "Anulada" con motivo) | `GET /merchants/:id/visits` solo trae `visitId`, `createdAt`, `businessDate`, `voided` | Ampliar los ítems del historial del comercio con `customerName` (nombre e inicial del apellido), `method`, `staffName` (ídem), `hasReview`, `stampRedeemed` y `voidReason`; y un filtro `window=24h`, calculado con el reloj del servidor |

No hace falta migración: todo sale de columnas que ya existen (`visits.method`, `visits.staff_id`, `visits.void_reason`, `reviews.visit_id`, `stamps.redemption_id`). El nombre del cliente se recorta en el servidor para no mandar el apellido completo al comercio.

## Fase 1 · API: datos que pide el diseño

- `packages/shared`: `since` en `merchantStaffMemberSchema`; `lookupsRemaining` en el listado; ítems ampliados en `merchantVisitHistoryResponseSchema` y `window` opcional en la consulta (solo para el comercio).
- `merchants-staff`: repositorio devuelve `created_at`; servicio y controlador pasan la cuota restante.
- `stamps-history`: repositorio con los joins (cliente, empleado, reseña, sello) y el filtro por fecha; el historial del cliente no cambia.
- Tests unitarios de servicio y de integración de las rutas (Testcontainers), citando RN-21 y RN-25. OpenAPI se regenera desde Zod.

## Fase 2 · Estructura del panel

- Rutas con el comercio en la URL (Implementation Decisions del spec 11): `/panel/[merchantId]/empleados` y `/panel/[merchantId]/metricas`. En `/metricas` va por ahora solo la sección de visitas; #91 suma las métricas arriba.
- `app/panel/[merchantId]/layout.tsx` con el **panel lateral del dueño** en escritorio (`SideNav`: logo, nombre del comercio, "Panel del dueño", destinos y "Abrir Modo caja" al pie). `ownerPanelDestinations` pasa a armar los `href` con el `merchantId`; se encienden Perfil y horarios, Empleados y Métricas y visitas.
- Guardia común del panel: sesión verificada, membresía de dueño en ese comercio. Un empleado ve "No tenés acceso a este comercio." y no ve los destinos del dueño; un comercio desactivado muestra el aviso. La seguridad la sigue decidiendo la API.

## Fase 3 · Empleados (`14b`)

- `h1` "Empleados" y la bajada del tablero.
- Tarjeta "Agregar empleado": texto de RN-21, campo "Email" y Primario "Agregar" en fila; error "No hay una cuenta verificada con ese email"; "Podés hacer hasta 20 búsquedas por hora. Te quedan N." con el dato de la API. 409 → "Esta cuenta ya es miembro del comercio"; 429 → aviso de límite.
- Banner de éxito "**Agregaste a <nombre> como empleado** Ya puede abrir el Modo caja de <comercio>."
- Tabla con encabezado `sunken`: Nombre, Email, Desde (`mono`) y "Quitar" (texto `error`).
- Diálogo "¿Quitar a <nombre>?" con el texto del tablero, "Cancelar" y "Quitar empleado" (Destructivo).
- Sin diseño, decidido acá: sin empleados → `EmptyState` "Todavía no agregaste empleados."; en el celular la tabla pasa a filas apiladas.
- Hook `use-merchant-staff.ts` en `src/lib/owner/`.

## Fase 4 · Visitas de las últimas 24 h (`14d`)

- `h2` "Visitas de las últimas 24 h" y "Podés anular una visita dentro de las 24 h, con un motivo."
- Tabla: Hora (`mono`, hora de Argentina), Cliente, Método ("QR del comercio" o "QR del cliente · <empleado>"), Estado y acción:
  - "Con reseña" o "Sello en el cartón" con el botón "Anular";
  - badge `lime` "Sello canjeado", sin botón, con "No se puede anular: el sello ya se usó en un canje";
  - badge `error` "Anulada" con "Motivo: …".
- Diálogo "Anular la visita de <cliente> de las <hora>": caja `sunken` si tiene reseña, el texto de RN-25, "Motivo" (5 a 500 caracteres, con `voidVisitRequestSchema`), "Cancelar" y "Anular visita" (Destructivo). Errores de la API (ventana vencida, sello consumido) en el diálogo.
- Sin diseño, decidido acá: sin visitas → `EmptyState` "No hubo visitas en las últimas 24 h."; celular con filas apiladas.
- Hook `use-merchant-visits.ts`.

## Fase 5 · Tests y documentación

- Componentes con MSW: agregar (éxito, cuenta inexistente, ya miembro), quitar con confirmación, anular con motivo (con y sin reseña), estados "Sello canjeado" y "Anulada", empleado sin acceso, comercio desactivado. axe en las dos pantallas.
- `docs/screens.md`: HU-17 y HU-25 con lo resuelto y los estados sin diseño decididos; diferencias en la tabla de la web. `docs/roles.md`, `docs/sad.md` y `CHANGELOG.md`.

## Fuera de alcance

Métricas y reseñas del panel (#91).

## Cambios al integrar #89

#89 entró en `develop` con su propio panel (`OwnerPanelLayout`). Quedó uno solo, `OwnerPanelShell`, en el layout de `/panel/[merchantId]`: monta también Menú y Programa de sellos y, en el celular, la barra inferior Menú · Sellos · Caja · Empleados · Más.
