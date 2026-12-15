# Plan de implementación: #259 - Compositor compacto del asistente

Rama: `fix/259-asistente-compositor-compacto` desde `develop`. PR a `develop`
con `Closes #259`. Estado: fases 1, 2, 3 y 5 hechas; la 4 quedó afuera.

## Objetivo y límites

En `/asistente`, a 360 px de ancho, el compositor mide menos de 170 px, el
estado vacío se ve completo, con el teclado abierto se ven la conversación y
"Preguntar", y al enviar la pantalla muestra la pregunta y el comienzo de la
respuesta. Solo web: no cambian la API, el modelo, el aviso de Groq ni los
datos de las tarjetas (RN-30). El footer no se toca.

Archivos: `apps/web/src/components/assistant/assistant-screen.tsx`,
`assistant-recommendation-card.tsx` (fase 4, opcional) y
`apps/web/app/asistente/page.test.tsx`.

Coordinación con #258 (otro agente): solo consumimos
`--bottom-nav-offset` con fallback; no definimos la variable ni tocamos la
barra inferior, así los dos PR no chocan.

## Decisiones de diseño

- **Una fila de entrada.** Campo y botón en la misma fila (`flex items-end
  gap-2`); el botón queda alineado abajo cuando el campo crece. Objetivo
  táctil de 44 px en ambos (`min-h-11`).
- **`field-sizing: content` es Limited en Baseline** (política de
  `css-architecture-engineering`): va como mejora progresiva. Base: `rows={1}`,
  `min-h-11`, `max-h-32`, `overflow-y-auto`, sin `resize-y`. Sin soporte, el
  campo queda de una fila con scroll interno: funciona igual. Con soporte,
  crece hasta 128 px.
- **Etiqueta y contador en una línea**: "Tu pregunta" a la izquierda y
  `n/500` a la derecha (`flex justify-between`). Ahorra la fila del contador.
- **Ayuda de teclado** con `hidden md:block`: en táctil no aplica. Sigue
  referenciada en `aria-describedby` (un elemento oculto igual aporta su
  texto como descripción), así el lector de pantalla no pierde la ayuda.
- **Aviso de Groq**: mismo texto, `text-xs leading-snug`, `mb-2`; se verifica
  que no pase de dos líneas a 360 px. Si pasa, se achica el padding lateral,
  nunca el texto.
- **Cancelar mientras espera**: la tarjeta pendiente ya tiene su botón
  Cancelar. En el compositor, durante la espera, "Preguntar" muestra
  `loading` y el Cancelar del compositor se saca para no romper la fila.
  *Pregunta abierta para la revisión* (ver abajo).
- **Scroll al enviar**: `block: 'start'` sobre el `<li>` del turno nuevo; la
  pregunta queda arriba y la respuesta debajo, lejos del compositor. El
  `scroll-mt` compensa el encabezado fijo superior si existe (el compositor
  está abajo, así que no hace falta compensarlo arriba); se mide en la fase 2.
  `behavior: 'smooth'` salvo con `prefers-reduced-motion: reduce`, que usa
  `'auto'`. Solo al enviar o reintentar, nunca por fases ni por la respuesta.
  El foco no se mueve: sigue en el campo (el `aria-live` ya anuncia).

## Fases

### Fase 1 — Compositor compacto (B1)
1. Offset: `bottom-[var(--bottom-nav-offset,calc(3.875rem+env(safe-area-inset-bottom)))]`
   y `md:bottom-0`. Padding `pt-3 pb-2`.
2. Aviso de Groq compacto; mensajes de email sin verificar y límite diario
   con `mb-1 text-xs` (siguen visibles y son los estados deshabilitados).
3. Fila etiqueta + contador; ayuda `hidden md:block`.
4. Fila campo + botón; textarea `rows={1}` con
   `[field-sizing:content] min-h-11 max-h-32 resize-none`.
5. Error de validación debajo de la fila, con `role="alert"` como hoy.

Verificación: `npm run lint:changed`, `npm run typecheck -w apps/web`,
`npm run test:web:changed`. Medir el alto con DevTools a 360×740.

### Fase 2 — Scroll a la pregunta nueva (B2)
1. Estado `scrollTargetId` que `sendQuestion` setea con el `turnId`.
2. `TurnView` recibe `id`/ref en el `<li>` (`data-turn-id`) y `scroll-mt-*`.
3. `useEffect` sobre `scrollTargetId`: busca el `<li>`, llama a
   `scrollIntoView` con el `behavior` según `matchMedia('(prefers-reduced-motion: reduce)')`
   y limpia el estado. Corre después del render, así el `<li>` ya existe.
4. Test: con `scrollIntoView` mockeado en jsdom, se llama una vez al enviar
   y no se vuelve a llamar al llegar la respuesta.

### Fase 3 — Encabezado compacto (B3)
`gap-1 pb-3` en celular (`md:` mantiene el actual). Descripción y
"Hasta 20 consultas por día" en un solo bloque que fluye: la nota pasa a
`<span>` en línea con separador ` · ` dentro del mismo `<p>`, en `md:` vuelve
a su propia línea (`md:block`). Textos iguales.

### Fase 4 — Tarjetas más cortas (B4, opcional)
`line-clamp-2` en el `<blockquote>` de la reseña; precio y puntaje del plato
en una línea (`flex flex-wrap gap-x-2`). Datos iguales (RN-30). Meta: menos
de 250 px por tarjeta. Se hace solo si las fases 1 a 3 cierran sin
sorpresas.

### Fase 5 — Revisión a mano (B5)
A 360×740 y 360×380 (teclado simulado) con la API simulada: vacío, espera,
respuesta, abstención, error, límite diario, email sin verificar. Además:
zoom 200 % / reflow a 320 px, foco visible en campo y botón, y modo oscuro
del sistema si aplica. Capturas en el PR. Antes del PR: `npm run typecheck`,
tests de `apps/web` y `/evaluate`.

## Tests

`apps/web/app/asistente/page.test.tsx` debe pasar; solo se ajustan los que
buscan la ayuda de teclado por texto (sigue en el DOM, oculta por CSS, así que
probablemente ninguno cambie). Nuevo test de scroll en la fase 2.

## Preguntas resueltas

1. El "Cancelar" del compositor se sacó; queda el de la tarjeta pendiente.
2. La fase 4 quedó fuera de este PR.

## Commits

Uno por fase, `fix(asistente): ...`, con `Closes #259` en el último.

## Resultado y desvíos

- A 360×740 el compositor mide 152 px (antes 282), con el estado vacío completo. A 320 px no hay
  desborde horizontal.
- El aviso de Groq queda en 12 px, el mínimo de `docs/design.md`, y a 360 px ocupa tres líneas
  (el ticket pedía dos); el texto no cambia.
- El scroll usa una ref (`scrollToTurnRef`) y un efecto sobre `[turns]`, no el estado
  `scrollTargetId`. El campo usa `field-sizing-content` sin `overflow-y-auto` explícito.
- A 360×380 (teclado simulado): al enviar se ven la pregunta, el comienzo de la respuesta y
  "Preguntar".
- El ejemplo del campo pasó a "Plato, precio o zona" (`docs/screens.md` actualizado).
- La nota de 20 consultas queda en su propio renglón: a 360 px no entra junto a la descripción.
- Se sacó el "Cancelar" del compositor; queda el de la tarjeta pendiente.
- Revisión a mano con API simulada: vacío, espera, respuesta, abstención, error, límite diario y
  email sin verificar. Falta probarlo en un celular real.
- Con email sin verificar, el aviso global empuja el estado vacío detrás del compositor; se
  alcanza con scroll.
