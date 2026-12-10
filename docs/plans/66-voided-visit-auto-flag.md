# Plan del ticket #66 — Denuncia automática al anular una visita

Spec: 6 (#19) · RN-25, RN-16 · Rama: `feat/66-denuncia-automatica-por-anulacion`

## Qué pide el ticket

> Anular una visita con reseña crea una denuncia para el admin en lugar de ocultarla (RN-25).
>
> - Denuncia a nombre del dueño con el motivo de la anulación
> - Si el dueño ya tenía una abierta, se reutiliza
> - Tests

## Lo que ya existe (hecho en el #53, verificado en este análisis)

El #53 implementó la denuncia automática completa, porque RN-25 no se podía probar sin decidir qué pasaba con la reseña:

- `stamps-void.service.ts` llama a `reviews.flagVoidedVisitReview(visitId, ownerId, reason, at)` **dentro de la misma transacción** de la anulación: si la escritura de la denuncia falla, se revierten visita, sello y denuncia (probado).
- `reviews-visit-flag.repository.ts` inserta la denuncia a nombre del dueño con el motivo de la anulación y, ante el conflicto de `uq_review_flags_review_user`, **conserva la que sigue abierta con su motivo original** (`setWhere: status != 'open'`) o **reabre la resuelta** con el motivo nuevo. La reapertura importa porque el dueño pudo denunciarla a mano antes de anular (la visita se anula una sola vez, así que el conflicto automático puro no existe).
- La carrera con la creación de la reseña no existe: las dos transacciones bloquean la visita con `FOR UPDATE`, así que se serializan.
- Tests unitarios (`reviews-visit-flag.service.test.ts`) y de integración (`visit-void.test.ts`): creación con reseña presente, conservación/reapertura en estados `open` y `rejected`, rollback completo y los casos concurrentes con la entrega del sello.

**Los tres criterios de aceptación ya se cumplen.** Lo que queda es cerrar dos huecos encontrados en este análisis y dejar la documentación al día.

## Los dos huecos encontrados

1. **Se denuncian reseñas que no necesitan decisión.** `findReview` trae cualquier reseña de la visita, incluso una **borrada** por el autor o una **ya oculta** por moderación. Las dos son ruido en la cola del admin:
   - la borrada ya no existe públicamente y aceptarla no cambia nada;
   - la oculta ya tuvo su decisión y, encima, desde el #65 una reseña de visita anulada **no se puede restaurar** (`409 review_not_restorable`), así que queda oculta para siempre: no hay nada que decidir.
2. **La denuncia automática es indistinguible de una manual.** En la cola el admin ve solo el motivo, sin saber que viene de una anulación — que es justo la evidencia fuerte de que la reseña es ilegítima.

## Decisiones a confirmar

1. **No se crea la denuncia si la reseña ya está oculta o borrada.** Solo se denuncian reseñas publicadas y no borradas, que son las que esperan una decisión. La lectura sigue sin bloqueo: la carrera benigna (el admin la oculta justo al mismo tiempo) se resuelve sola, porque aceptar sobre una ya oculta resuelve sin tocar nada (#65).
2. **El motivo guarda el contexto:** `Visita anulada por el dueño: <motivo de la anulación>`. El motivo de la anulación sigue entero adentro (el criterio se cumple) y el admin entiende de dónde salió la denuncia. Una denuncia manual abierta se sigue reutilizando con su motivo original, sin prefijo, porque esa sí es manual.
3. **El tope de 10 denuncias por día no se toca.** Cuenta las automáticas porque son filas del mismo usuario, pero el efecto es despreciable (el dueño tendría que anular 10 visitas con reseña en un día) y el tope existe contra el abuso manual. Queda documentado, sin código.
4. **No hay endpoints nuevos, ni migraciones, ni cambios de contrato.** Es un ajuste interno del flujo de anulación más tests y docs.

## Fase 1 — Filtrar y contextualizar la denuncia automática · Estado: Completa

- `reviews-visit-flag.repository.ts`: `findReview` devuelve la reseña solo si `status = 'published'` y `deleted_at IS NULL` (no hace falta traer el estado: la consulta ya filtra).
- `reviews-visit-flag.service.ts`: el motivo se guarda como `Visita anulada por el dueño: <motivo>`; el servicio deja de ser un pasamanos trivial y concentra la regla.
- Tests unitarios nuevos/actualizados: no se denuncia la oculta ni la borrada (a nivel repositorio el filtro lo da la consulta; a nivel servicio, el formato del motivo). Los de integración cubren el resto.
- Verificación: tests, typecheck y lint.

## Fase 2 — Integración · Estado: Completa

Actualizar y extender `apps/api/test/integration/visit-void.test.ts`:

- el test existente de creación espera el motivo con el prefijo;
- agregar `'accepted'` al `it.each` de reapertura (una denuncia aceptada sobre una reseña que sigue publicada — posible si se ocultó por otro motivo y se restauró antes de la anulación — se reabre con el motivo nuevo);
- anular con la reseña **oculta** no crea ni reabre denuncia;
- anular con la reseña **borrada** no crea ni reabre denuncia;
- una denuncia manual **abierta** del dueño se conserva aunque el motivo nuevo llevaría prefijo;
- recorrido completo: la denuncia automática aparece en la cola del admin del #65 y aceptarla oculta la reseña (conecta los dos tickets).
- Verificación: tests, typecheck y lint.

## Fase 3 — Documentación y cierre · Estado: Completa

- `docs/sad.md`: la sección de la anulación (#53) no menciona la denuncia automática; se agrega el comportamiento completo (creación, reuso/reapertura, filtro de ocultas y borradas, prefijo del motivo) con la referencia cruzada a la moderación del #65.
- `CHANGELOG.md` en `[Sin publicar]`; este plan con el estado al día.
- `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` en verde. `/evaluate` si hay cuota; si no, revisión manual documentada.
- Commit, push y PR solo con la confirmación del usuario.

## Desviaciones registradas durante la implementación

1. **Recorte a 500 caracteres.** El plan no lo mencionaba: el motivo de la anulación admite hasta 500 caracteres y `ck_review_flags_reason_length` limita la denuncia a otros 500, así que el prefijo solo podía violar el check. El texto final se recorta a 500 puntos de código Unicode (`[...texto]`, como cuenta PostgreSQL), así nunca viola el constraint ni corta un par de surrogates a la mitad.
2. **Fixture de contadores en la integración.** El recorrido completo con la cola inserta la reseña directo en la base, así que el test reproduce también el `score_sum`/`review_count` que el alta real habría sumado; sin eso, el descuento de la moderación violaba `ck_merchants_score_sum` y el test veía un 500.
