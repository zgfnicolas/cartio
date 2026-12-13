# Plan: denunciar una reseña

Fecha: 2026-12-13 · Issue: #84 (spec #23, ticket 10.6) · Rama: `feat/84-denunciar-resena` · Base: `origin/develop` (`f88e501`, incluye #83) · Estado: Implementado, pendiente de revisión

## Pedido y alcance

El issue #84 pide que una persona verificada pueda denunciar una reseña con un motivo, con un diálogo para escribirlo y confirmar el envío, mensajes para el límite y para una denuncia repetida, y tests. El bloqueo #77 ya está integrado; `develop` también incluye #83.

Este cambio agrega la interacción en la ficha pública del comercio. No rehace ni cambia la API de denuncias, que ya está implementada en el módulo `reviews`, ni la cola y las acciones de moderación del administrador.

## Lo que ya existe

- `POST /api/v1/reviews/:reviewId/flags`, protegido para clientes verificados. El servidor vuelve a comprobar sesión, rol y verificación.
- Contratos compartidos `createReviewFlagRequestSchema` y `reviewFlagResponseSchema`. El motivo se recorta y valida entre 5 y 500 puntos de código Unicode.
- Una denuncia por persona y reseña (`409 flag_already_exists`) y un máximo de 10 en las últimas 24 horas (`429 rate_limited`), con tests unitarios y de integración de API.
- `MerchantReviewCard` muestra reseñas públicas y respuestas; las respuestas del comercio no se pueden denunciar (RN-16).
- `BottomSheet` ya implementa la hoja modal accesible y adaptable, como pide `docs/screens.md` para `13f-denunciar-mobile`.

## Decisiones de implementación

1. Agregar una acción **Denunciar** a cada reseña pública. Mostrarla solo si `useCurrentUser` confirma una sesión activa, rol `customer` y email verificado; no mostrarla a visitantes, cuentas sin verificar ni administradores. Dueños y empleados son clientes y pueden denunciar, incluso reseñas de su comercio. También pueden denunciar su propia reseña: RN-16 no lo prohíbe y el API actual lo permite.
2. Abrir la hoja `13f-denunciar-mobile` sobre la ficha, con el título **Denunciar reseña**, autor, aclaración de que la revisa el administrador y de que solo se admite una denuncia por persona y reseña; un campo obligatorio **Motivo** con ayuda, contador y validación compartida; y **Cancelar** / **Enviar denuncia**. El envío explícito confirma la acción; no se agrega un segundo diálogo.
3. Enviar con `useSessionApiClient` y TanStack Query al endpoint existente, validando request y respuesta con los esquemas compartidos. Mantener la hoja abierta si falla el envío y conservar el motivo.
4. En éxito, mostrar dentro de la hoja **Recibimos tu denuncia** y **No te vamos a mandar un mail con el resultado**, con una acción para cerrar.
5. Traducir los errores de dominio sin depender del texto del servidor: para `flag_already_exists`, mostrar **Ya denunciaste esta reseña**; para el `rate_limited` de este endpoint, **Llegaste al límite de 10 denuncias por día, probá más tarde**. Los errores de validación se asocian al campo; los demás usan el mensaje estándar.
6. No agregar migraciones, dependencias, rutas nuevas ni cambios en reglas, permisos o endpoints. El servidor sigue siendo la autoridad para los permisos y los límites.

## Fases

### 1. Envío y errores

- Crear un hook de web para `POST /reviews/:reviewId/flags` bajo `apps/web/src/lib/reviews/`.
- Usar `createReviewFlagRequestSchema` y `reviewFlagResponseSchema`; no duplicar la regla 5–500 en otro esquema.
- Manejar `flag_already_exists`, el `rate_limited` contextual, validación, pérdida de sesión y fallos de red sin descartar lo escrito.

### 2. Hoja y acceso desde la reseña

- Integrar la acción y la hoja en `MerchantReviewCard`; no ofrecer denunciar una respuesta del comercio.
- Aplicar el gating de sesión y verificación con `useSession` y `useCurrentUser`; el API mantiene las comprobaciones de seguridad definitivas.
- Campo con etiqueta visible, ayuda enlazada, requerido, conteo de puntos Unicode y errores accesibles. Validar al enviar y no interrumpir mientras la persona escribe.
- Mantener cierre por Cancelar, Escape y toque fuera, foco dentro de la hoja y retorno al botón disparador al cerrar; usar el componente existente.

### 3. Pruebas y documentación

- Tests web con MSW: éxito y mensaje sin email; motivo vacío/corto/largo; `409` por denuncia repetida; `429` por límite; error de red; petición con el `reviewId` correcto.
- Tests de presentación: hoja accesible con `axe`; gating para visitante, no verificado y administrador; cliente verificado puede abrirla; texto de aclaración y acción de envío.
- Actualizar `docs/screens.md` para registrar los estados de repetida y límite, `apps/web/README.md` si cambia el inventario del componente o hook, y `CHANGELOG.md` en `[Sin publicar]`.

## Aceptación y verificación

- Una persona cliente autenticada y verificada puede abrir la hoja, escribir un motivo válido y enviar una sola denuncia por reseña.
- Ve confirmación al enviarla, y mensajes específicos si ya la denunció o alcanzó el límite diario.
- Visitantes, personas no verificadas y administradores no ven la acción; las restricciones también las impone el API.
- La hoja funciona con teclado, conserva foco y asocia etiqueta, ayuda y errores al motivo.
- Sin dependencias nuevas ni cambios en `apps/api/drizzle/`.
- Correr `npm test`, `npm run lint` y `npm run typecheck`; `/evaluate` antes del PR. Commit, push y PR quedan para la persona usuaria.

## Estado

- [x] Issue #84 y sus criterios consultados.
- [x] `develop` actualizado; la dependencia #77 y el ticket #83 están integrados.
- [x] Rama `feat/84-denunciar-resena` creada desde `origin/develop`.
- [x] Plan aprobado por la persona usuaria.
- [x] Implementación.
- [x] Tests del ticket: 8 tests web focalizados pasan.
- [x] `npm run lint` pasa sin errores; quedan advertencias preexistentes de `<img>` en la ficha.
- [x] `npm run typecheck` pasa.
- [x] `git diff --check` pasa.
- [x] `npm test` completo: 85 tests de scripts, 87 suites de API (622 pasan y 1 omitido), 108 suites web (1.014 pasan) y 70 tests de `shared`.
