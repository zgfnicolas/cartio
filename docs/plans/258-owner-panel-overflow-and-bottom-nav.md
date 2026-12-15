# Plan de implementación: #258 · Desborde del panel del dueño y barra inferior

Rama: `fix/258-desborde-del-panel-y-barra-inferior` desde `develop`. PR a
`develop` con `Closes #258`. Solo `apps/web` y docs; sin API ni reglas de
negocio. En paralelo corre #259 (compositor del asistente): no tocamos
`apps/web/src/components/assistant/` ni su página, para no pisarnos.

## Objetivo

A 320, 360 y 390 px ninguna pantalla del panel desborda en horizontal, la
barra inferior se ve entera, tiene 4 lugares con etiquetas legibles, y al
escribir en un campo la barra se aparta para no tapar el botón del
formulario.

## Estado actual

- `components/owner/owner-profile-screen.tsx:255`: `grid gap-5 lg:grid-cols-2`
  sin columna en celular; la pista implícita toma el min-content de los
  `input type=file` y las filas de horas (380 px).
- `components/owner/owner-bottom-nav.tsx`: Menú · Sellos · Caja · Empleados ·
  Más (5).
- `components/navigation/bottom-nav.tsx`: `auto-cols-fr` (= `minmax(auto, 1fr)`,
  no achica bajo el texto); exporta `bottomNavOffsetClass`, que usan
  `app-shell.tsx` y `owner-panel-shell.tsx`.
- `styles/globals.css` tiene `:root` y `@layer base`; `app/layout.tsx`
  exporta `viewport`.

## Decisiones de UX/UI

1. **4 destinos en el panel: Menú · Sellos · Caja · Más.** Caja es la tarea
   de mostrador (frecuencia alta, Fitts); Empleados es configuración
   ocasional y pasa a "Más". Mantiene el ancho por destino ≥ 72 px a 320 px,
   por encima del target de 44 px, y la etiqueta entra sin recorte.
2. **"Más" se marca como actual cuando el destino está adentro**, Empleados
   incluido (ya lo hace con `rest.some(current)`; ahora Empleados cae en
   `rest`). Así nunca se pierde el "dónde estoy".
3. **La hoja "Más" lista los destinos con su ícono** (mismo ícono de la
   barra lateral), con `aria-current` y fondo `blue-soft` en el actual, y un
   separador antes de "Cambiar de comercio" / "Volver a mi perfil". Cambio
   chico que hace la hoja coherente con la barra; nada de estilos nuevos
   fuera de `docs/design.md`.
4. **Barra oculta con el teclado, por foco y no por alto de pantalla.** Si
   un `input`/`textarea`/`select` editable tiene foco, la barra baja con
   `translate-y-full` (transición corta, sin animación con
   `prefers-reduced-motion`) y el `padding-bottom` del contenido pasa a 0
   vía `--bottom-nav-offset`. Se excluyen checkbox, radio, file, range,
   color y botones: no abren teclado y ocultar la barra ahí sería un salto
   gratuito. Ocultarla por altura rompería el horizontal.
5. Celdas de la barra con `min-w-0` y `truncate` como red: si un texto no
   entra se corta con elipsis, nunca empuja la página.

## Fases

### Fase 1 · Desborde del perfil (A1)

- `owner-profile-screen.tsx`: `grid grid-cols-1 gap-5 lg:grid-cols-2` y
  `min-w-0` en las tarjetas; revisar que los `input type=file` y las filas
  de horarios tengan `w-full min-w-0` (si una fila de horas no entra a
  320 px, que envuelva con `flex-wrap`, no que achique los campos bajo 44 px).
- Verificar en el navegador a 320/360/390:
  `document.documentElement.scrollWidth === visualViewport.width`.

### Fase 2 · Barra de 4 lugares (A2)

- `owner-bottom-nav.tsx`: sacar `staff` de la barra; queda en `rest`. Hoja
  "Más" con íconos, estado actual y separador (decisión 3). Actualizar el
  JSDoc.
- `bottom-nav.tsx`: `auto-cols-[minmax(0,1fr)]`; `min-w-0` en `li`;
  etiqueta en `<span className="max-w-full truncate">`. Igual en el
  disparador de "Más".
- Tests: `owner-panel-shell.test.tsx` (línea 48–55) pasa a
  `['Menú', 'Sellos', 'Caja']` + "Más", y un caso nuevo: en `/empleados`
  "Más" queda marcado y la hoja tiene Empleados con `aria-current="page"`.

### Fase 3 · Barra fuera de vista con el teclado (A3)

- `globals.css`, en `@layer base`:
  `:root { --bottom-nav-offset: calc(3.875rem + env(safe-area-inset-bottom)); }`
  y `body:has(:is(input:not([type=checkbox],[type=radio],[type=file],[type=range],[type=color],[type=button],[type=submit]), textarea, select, [contenteditable]):focus) { --bottom-nav-offset: 0px; }`.
- `bottom-nav.tsx`: `bottomNavOffsetClass` pasa a
  `pb-(--bottom-nav-offset) md:pb-0`; la `nav` agrega una clase/atributo que
  la traslada fuera de vista cuando el offset es 0 (misma condición
  `:has`, `translate-y-full`, `transition-transform`,
  `motion-reduce:transition-none`). Al estar oculta, `aria-hidden` no hace
  falta: sigue en el DOM y en el orden de tabulación es aceptable porque el
  foco está en el campo; si el usuario tabula hasta ella, el `:has` deja de
  cumplirse y vuelve.
- `app/layout.tsx`: `interactiveWidget: 'resizes-content'` en `viewport`
  para que Chrome Android achique el viewport y `scrollIntoView` del campo
  funcione.
- Test de `app-shell.test.tsx` que compara `bottomNavOffsetClass` sigue
  valiendo (se importa la constante). El comportamiento con foco se prueba
  a mano (jsdom no aplica CSS).

### Fase 4 · Tope de 4 lugares (A4)

- `destinations.test.ts`: "la barra inferior del cliente no pasa de 4
  lugares contando la cuenta" con los destinos actuales, y `it.todo` "con
  Inicio encendido serían 5: decisión abierta en #258 (fusionar con
  Comercios o dejarlo arriba)".

### Fase 5 · Revisión a mano y docs (A5)

- Con `npm run dev` y la API simulada, a 320 y 360 px: `/panel/<id>`,
  `/programa`, `/empleados`, `/metricas`, `/menu`. Medir `scrollWidth` y
  probar foco en un campo. Lo que desborde y lleve más de 15 min va a un
  issue nuevo.
- `docs/screens.md`: línea 143 (Dueño: "Menú · Sellos · Caja · Más;
  Empleados en Más"), detalle de la barra inferior ("hasta cuatro
  destinos"; se oculta con el teclado), fila nueva en la tabla de
  discrepancias (`07-menu-editor-mobile` dibuja 5), y la decisión abierta
  de Inicio junto a la línea 142.
- `CHANGELOG.md`: entrada en "Sin publicar › Corregido".

## Cambios respecto del plan

- **Decisión 4 y fase 3:** el ocultamiento solo aplica en pantallas táctiles (`pointer: coarse`),
  para que en una ventana angosta de computadora la barra no desaparezca. El CSS quedó suelto en
  `globals.css`, no en `@layer base`; usa `translate: 0 100%`, excluye los campos `readonly` y no
  incluye `contenteditable`.
- **Fase 3:** los botones fijos de `owner-menu-item-form.tsx` usan `--bottom-nav-offset`.
- **Fase 5:** a 320 px el nombre de un producto quedaba aplastado en `owner-menu-screen.tsx`; se le
  dio un ancho base para que los botones bajen de línea.
- **Pendiente:** probar en un celular real que la barra se oculte y que "Guardar producto" responda
  al primer toque. El compositor del asistente lo resuelve #259.

## Verificación

Por fase: `npm run lint:changed`, `npm run typecheck -w apps/web`,
`npm run test:web:changed`. Antes del PR: `npm test -w apps/web`,
`npm run build`, `/evaluate`.

## Riesgos

- Safari iOS no achica el layout viewport con el teclado: por eso ocultamos
  por foco y no confiamos solo en `interactiveWidget`.
- `:has()` está soportado en los navegadores objetivo (Safari 15.4+, Chrome
  105+); sin soporte, la barra simplemente queda visible como hoy.
- Conflicto con #259 solo si toca `bottom-nav.tsx` o `globals.css`;
  coordinar antes de mergear el segundo PR.
