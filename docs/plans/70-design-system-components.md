# Plan: componentes del sistema de diseño

Fecha: 2026-12-05 · Issue: #70 (spec #21, ticket 8.2) · Rama: `feat/70-componentes-sistema-diseno` · Estado: Fases 1 a 4 hechas; falta `/evaluate` y el PR

## Contexto
#69 dejó la base de `apps/web`: Next.js, Tailwind 4 con los tokens de `docs/design.md` en `src/styles/globals.css`, `components.json` de shadcn (estilo `new-york`, alias `@/components/ui`, `iconLibrary: lucide`), `cn` en `src/lib/utils.ts`, Vitest con jsdom, Testing Library y MSW, y una CSP con nonce en `proxy.ts` (`style-src 'self' 'nonce-…'`, sin `'unsafe-inline'`). `radix-ui` y `lucide-react` quedaron para este ticket.

Este ticket arma las primitivas que usan las pantallas de cuenta (#72–#74) y los specs siguientes.

**Criterios de aceptación (#70):**
- Botón, campo, tarjeta, badge, diálogo y esqueleto con los tokens.
- Áreas táctiles de 44 px y foco visible.
- Tests de componentes y axe.

**En paralelo:** otro agente implementa #71 (cliente HTTP, sesión en memoria, errores por `code` y aviso de RNF-10). Este plan no toca `src/lib/` salvo `utils.ts` ni el setup de los tests (`test/setup.ts`, `test/msw-server.ts`), y no arma el aviso "Estamos despertando el servidor…": es de #71. La lista de archivos compartidos está al final.

**Fuera de alcance:**
- Componentes de dominio: tarjeta de comercio, cartón de sellos y marcador del mapa (specs 9 a 13).
- Chip de filtro (spec de descubrimiento), hoja inferior, tabs, toasts, `AlertDialog`, `Select`, `Textarea` y `Checkbox`: los agrega el primer ticket que los necesite.
- Formularios con React Hook Form: el campo queda listo para usarse con `register`, pero el primer formulario es de #72.
- Tema oscuro (`docs/design.md` › Pendiente).
- El color `cream` definitivo: los componentes usan los tokens, así que el cambio de color no los toca.

## Decisiones a confirmar antes de implementar

1. **Fondo del diálogo.** `docs/design.md` prohíbe las transparencias, pero un diálogo modal necesita tapar la página sin esconderla del todo. **Elegido el 2026-12-05:** `bg-ink/50` como única excepción, anotada en `docs/design.md` › Componentes › Diálogo. Alternativa: fondo `cream` opaco a pantalla completa, que se lee como una página nueva y no como un diálogo.
2. **Diálogo con Radix y la CSP.** El `Dialog` de Radix bloquea el scroll con `react-remove-scroll`, que inserta un `<style>` en el `<head>`. La CSP de #69 lo bloquea: sin nonce, el scroll de fondo no se traba y la consola muestra una violación en cada apertura. Opciones:
   - **a (elegida el 2026-12-05):** sumar `get-nonce@1.0.1` como dependencia directa (es la que lee `react-style-singleton`; librería terminada, sin dependencias) y llamar a `setNonce(nonce)` desde un Client Component montado en el layout, con el nonce que el layout lee de `x-nonce`. No afloja la CSP.
   - **b:** `<dialog>` nativo con `showModal()`, sin Radix para este componente. Sin dependencias ni `<style>` inyectado, pero hay que resolver a mano el bloqueo del scroll y la vuelta del foco en Safari, y jsdom no implementa bien `showModal()`, así que los tests necesitan un stub.
   - **Descartada:** `style-src 'unsafe-inline'`, que anula la protección del nonce en los estilos.
3. **Código de shadcn escrito a mano**, igual que hizo #69 con `components.json`: se parte del código `new-york` de cada componente y se adapta a la mecánica de cartón, sin correr `npx shadcn add`. La CLI descarga y ejecuta código de npm en el momento y puede instalar dependencias por su cuenta. Cada archivo cita su origen en un comentario corto, para poder compararlo con upstream (`.agents/skills/tailwind-shadcn-design-system/references/shadcn.md` › Actualizar un componente).
4. **axe en Vitest con `axe-core@4.14.0` directo** (dev, `-w apps/web`), con un helper propio en `test/axe.ts`. Es la misma versión que trae `@axe-core/playwright@4.14.0` (`~4.14.0`, `docs/stack.md` › Herramientas), así el monorepo tiene una sola. Descartado: `vitest-axe`, sin releases desde enero de 2025 y en `0.1.0`. jsdom no calcula colores ni tamaños, así que el helper apaga `color-contrast` y `target-size`: el contraste ya está calculado en `docs/design.md` › Color y los tamaños se miden en Chromium en la Fase 4. Si `axe-core@4.14.0` tiene menos de un mes al instalar, freno y pregunto (CONTRIBUTING.md › Dependencias).
5. **Sin página de muestra** de los componentes en `app/`: sería una ruta pública más en producción. La revisión visual de la Fase 4 usa una página local que no se commitea.

## Diseño de los componentes

Todos en `apps/web/src/components/ui/`, en kebab-case, con `cn` para que un `className` externo pueda ajustar el layout (ancho, alineación) y sin margen externo. Ninguno usa `outline-none`: el foco lo da la regla `:focus-visible` de `globals.css` (anillo `blue` de 2 px separado 2 px), que sobrevive a forced colors.

| Componente | Archivo                               | Base                                | Qué exporta                                                                                                                   |
| ---------- | ------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Botón      | `button.tsx`                          | `Slot` de `radix-ui` para `asChild` | `Button`, `buttonVariants`                                                                                                    |
| Badge      | `badge.tsx`                           | `span`                              | `Badge`, `badgeVariants`                                                                                                      |
| Tarjeta    | `card.tsx`                            | `div` y `h2`–`h3`                   | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`                                             |
| Esqueleto  | `skeleton.tsx`                        | `div`                               | `Skeleton`                                                                                                                    |
| Campo      | `field.tsx`, `input.tsx`, `label.tsx` | `label` e `input` nativos           | `Field`, `FieldLabel`, `FieldDescription`, `FieldError`, `Input`, `Label`                                                     |
| Diálogo    | `dialog.tsx`                          | `Dialog` de `radix-ui`              | `Dialog`, `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter`, `DialogClose` |

- **Botón** (`docs/design.md` › Botón): variantes `default` (Primario, `orange` con `ink`), `secondary` (`paper` con `ink`), `blue` (`blue` con blanco) y `destructive` (`error` con blanco); tamaños `default` (`min-h-11`, 44 px) y `cashier` (`min-h-12`, 48 px en el Modo caja; GLOSSARY.md: `CashierMode`). `type="button"` por defecto. Mecánica de cartón: `border-2 border-ink shadow-md`, hover que sube, active que baja, transición de 120 ms solo sobre `transform` y `box-shadow`, y sin desplazamiento con `motion-reduce`. Deshabilitado y `aria-disabled`: `sunken`, `ink-muted`, sin sombra. Ícono de lucide a 20 px. Cargando: prop `loading` que pone `aria-busy` y `aria-disabled` sin perder el foco. `asChild` para un enlace con aspecto de botón (un enlace que navega nunca es un `<button>`).
  - El mapeo de `docs/design.md` pone `--secondary` en `blue`, pero la tabla del botón dice que Secundario es `paper`. El botón sigue la tabla (lo dice la skill de shadcn) y no usa `bg-secondary`. Lo anoto en `docs/design.md` › Pendiente para que el equipo decida.
- **Badge** (`docs/design.md` › Badges y chips): `caption`, `radius-sm`, borde de tinta. Variantes `default` (`paper`, tipo de comercio), `tag` (`sunken`, SIN TACC o vegano), `open` (punto `success` más el texto), `closed` (`ink-muted`, sin punto) y `reward` (`lime`, el único badge de ese color). El estado nunca va solo en el color: siempre con texto. El punto es decorativo (`aria-hidden`).
- **Tarjeta:** `paper`, `stroke`, `radius-md`, `shadow-md`, padding `space-4`. `CardTitle` usa `h3` por defecto con `as` para cambiar el nivel, porque el nivel depende de la pantalla. Una variante `interactive` suma el hover que sube, para cuando toda la tarjeta es un enlace (lo usa la tarjeta de comercio del spec 9); el enlace lo pone el consumidor con `asChild`.
- **Esqueleto:** bloque `sunken` con el radio del elemento que reemplaza y `motion-safe:animate-pulse`. Es decorativo (`aria-hidden`): quien lo usa pone `aria-busy` en el contenedor y un texto "Cargando…" visualmente oculto. Lo documento así en el componente y en `docs/design.md`.
- **Campo** (`docs/design.md` › Campo de formulario):
  - `Field` agrupa etiqueta, input, ayuda y error apilados con `gap-1`, y genera con `useId` los ids que conectan las piezas por contexto: `htmlFor`, `aria-describedby` (ayuda y error) y `aria-invalid` cuando hay error. Así un formulario de #72 no arma ids a mano.
  - `Input`: `paper`, `border-2 border-ink`, `radius-sm`, padding `space-3`, `min-h-11`, texto a 16 px (`text-base`, para que iOS no haga zoom), foco con `shadow-sm` además del anillo, y `aria-invalid:border-error`. Reenvía `ref` (React 19, `ref` como prop) para que sirva con `register` de React Hook Form.
  - `Label` es un `label` nativo con `label` (`text-sm font-semibold`): no hace falta el `Label` de Radix.
  - `FieldError` muestra el mensaje en `error` y no renderiza nada si no hay mensaje. El anuncio al lector de pantalla sale de `aria-describedby` cuando el foco vuelve al campo; el foco al primer error lo maneja el formulario (#72).
- **Diálogo:** `paper`, `stroke`, `radius-lg`, `shadow-lg`, ancho máximo de 480 px con márgenes de `space-4` en el celular; fondo según la decisión 1. Botón de cierre con ícono `X` y `aria-label="Cerrar"`, de 44 px. Título obligatorio: si una pantalla no quiere mostrarlo, va visualmente oculto, nunca ausente. Animación de apertura solo con `motion-safe`. Foco inicial, trampa de foco, Escape y vuelta del foco al disparador vienen de Radix, sin wrappers que los rompan.

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde, y se detiene para revisión)

### Fase 1 — Dependencias y base de los tests
- **Dependencias (con permiso, versiones exactas):**
  - `-w apps/web`: `radix-ui@1.8.1` y `lucide-react@1.70.0` (`docs/stack.md` › Web).
  - dev `-w apps/web`: `axe-core@4.14.0` (decisión 4).
  - Si se elige la opción a de la decisión 2: `get-nonce@1.0.1` en `-w apps/web`.
  - Si `strict-allow-scripts` pide aprobar algún install script, freno y pregunto.
- `apps/web/test/axe.ts`: `expectNoAxeViolations(container)` corre `axe.run` sobre el contenedor con `color-contrast` y `target-size` apagadas, y falla con la lista de violaciones (regla, nodo y ayuda) en el mensaje. Archivo nuevo: no toca `test/setup.ts`.
- `src/lib/utils.ts`: `cn` con `extendTailwindMerge` para que `text-display` y `text-h1` no choquen con los colores `text-*` (`cn('text-h1', 'text-ink')` hoy descarta uno). Test nuevo en `utils.test.ts`.
- `docs/stack.md`: filas de `axe-core` (y `get-nonce` si aplica), con el motivo.

### Fase 2 — Botón, badge, tarjeta y esqueleto
- `button.tsx`, `badge.tsx`, `card.tsx` y `skeleton.tsx` según "Diseño de los componentes".
- **Tests** (`*.test.tsx` al lado de cada componente, títulos en español):
  - Botón: cada variante y tamaño pone sus clases; `type="button"` por defecto; `asChild` renderiza un `<a>` con las clases del botón; `disabled` no dispara `onClick`; `loading` pone `aria-busy` y `aria-disabled`, conserva el foco y no dispara `onClick`; un botón solo con ícono sin `aria-label` falla axe (test del helper); `min-h-11` en el tamaño por defecto y `min-h-12` en `cashier`.
  - Badge: cada variante; `open` tiene el punto con `aria-hidden` y el texto visible.
  - Tarjeta: `CardTitle` es `h3` por defecto y respeta `as`; `interactive` con `asChild` renderiza un enlace.
  - Esqueleto: `aria-hidden` y `motion-safe:animate-pulse`.
  - axe sin violaciones en todos.
  - Ningún componente usa `outline-none` (un test recorre los archivos de `src/components/ui/`).

### Fase 3 — Campo y diálogo
- `label.tsx`, `input.tsx`, `field.tsx` y `dialog.tsx` según "Diseño de los componentes".
- CSP del diálogo según la decisión 2. Con la opción a: `src/components/style-nonce.tsx` (`'use client'`) llama a `setNonce` con el nonce que recibe por prop, y `app/layout.tsx` lo monta con `(await headers()).get('x-nonce')`.
- **Tests:**
  - Campo: la etiqueta enfoca el input al hacer clic (`htmlFor`); `aria-describedby` apunta a la ayuda y, con error, también al mensaje; `aria-invalid` solo con error; sin mensaje no hay nodo de error; el input reenvía `ref`; texto a 16 px (`text-base`) y `min-h-11`; axe sin violaciones con y sin error.
  - Diálogo: abre desde el disparador; tiene `role="dialog"`, `aria-modal`, título y descripción conectados; el foco entra al diálogo; Tab no sale del diálogo; Escape y el botón "Cerrar" lo cierran; el foco vuelve al disparador; axe sin violaciones con el diálogo abierto.
  - Con la opción a: `StyleNonce` llama a `setNonce` con el valor recibido.

### Fase 4 — Verificación en Chromium y documentación
- **Verificación visual** con `npm run build -w apps/web && npm run start -w apps/web` y una página local que no se commitea, con todos los componentes y variantes, en Chromium (Playwright):
  - áreas táctiles: `getBoundingClientRect` de botones, inputs y el cierre del diálogo ≥ 44 px de alto (y 48 px en `cashier`);
  - foco visible con Tab en cada control, también con *forced colors* emulado;
  - hover, active y deshabilitado según `docs/design.md`; sin desplazamiento con `prefers-reduced-motion`;
  - el diálogo abre sin violaciones de CSP en la consola y traba el scroll de fondo;
  - captura a 375 px para la revisión.
- **Documentación:**
  - `docs/design.md` › Componentes: secciones nuevas de Diálogo y Esqueleto, la variante `interactive` de la tarjeta y el campo con `Field`. En Pendiente: sacar "diálogo" de los componentes que faltan y anotar la inconsistencia de `--secondary`.
  - `apps/web/README.md`: qué hay en `src/components/ui/` y cómo correr axe en un test.
  - `CHANGELOG.md` › `[Sin publicar]`.
  - `docs/plans/2026-11-30_project-foundation.md` › Fase 5: marcar los componentes base si figuran entre sus ítems.
- `/evaluate` antes del PR; commit, push y PR con permiso, con `Closes #70` y `Refs: RNF-05`.

## Verificación
- `npm test`, `npm run lint`, `npm run typecheck` y `npm run build` en verde desde la raíz.
- Los tests de cada componente pasan axe.
- Verificación en Chromium de la Fase 4: 44 px, foco visible, estados, CSP y diálogo.

## Riesgos
- **CSP y Radix:** además del `<style>` de `react-remove-scroll`, otra primitiva puede usar `style=""` en el HTML del servidor. Los atributos `style` que pone React en el navegador van por CSSOM y la CSP no los bloquea; el HTML del servidor sí. Si la Fase 4 muestra una violación, se suma `style-src-attr 'unsafe-inline'` con su test, sin relajar `style-src` (lo previó #69).
- **axe en jsdom** no ve contraste ni tamaños: por eso esas dos reglas se miden en Chromium. El E2E con `@axe-core/playwright` de la semana 3 las cubre en cada pantalla.
- **Conflictos con #71:** los archivos compartidos son pocos y de bloques separados; el segundo PR en mergearse actualiza su rama (CONTRIBUTING.md › Specs, tickets y planes).

## Archivos que toca este ticket
- **Nuevos:** `apps/web/src/components/ui/{button,badge,card,skeleton,label,input,field,dialog}.tsx` con sus `*.test.tsx` (`input` y `label` se prueban dentro de `field.test.tsx`), `focus-ring.test.ts`, `apps/web/test/axe.ts` con su test y, con la opción a de la decisión 2, `apps/web/src/components/style-nonce.tsx` con su test.
- **Modificados:** `apps/web/src/lib/utils.ts`, `apps/web/src/lib/utils.test.ts`, `apps/web/app/layout.tsx`, `apps/web/package.json`, `package-lock.json`, `docs/stack.md`, `docs/design.md`, `apps/web/README.md`, `CHANGELOG.md` y este plan.
- `docs/plans/2026-11-30_project-foundation.md` no cambió: su Fase 5 no lista los componentes base.

## Resultado de la verificación en Chromium (Fase 4)
Con el build de producción (`next start`) y una página local sin commitear, a 375 px:

- **Tamaños:** botones de 47 px de alto (48 px los `cashier` y `destructive`), inputs de 51 px y cierre del diálogo de 44×44 px.
- **Foco:** anillo visible con Tab en cada control, también con `forced-colors: active`.
- **Estados:** hover sube 2 px con `shadow-lg`, active baja 2 px con `shadow-sm`, deshabilitado en `sunken` sin sombra; con `prefers-reduced-motion` no hay desplazamiento y el esqueleto no pulsa.
- **Diálogo:** abre sin violaciones de CSP en la consola, el `<style>` de Radix lleva el nonce y el scroll de fondo queda trabado.
- **CSP:** la única violación que apareció era un `style=""` de la página de prueba, no de un componente; no hizo falta `style-src-attr`.

## Archivos compartidos con #71
Archivos que este plan modifica y que #71 probablemente también toque. Los cambios de cada lado van en bloques distintos, así que el conflicto, si aparece, se resuelve al actualizar la rama:

| Archivo                   | Qué cambia acá                                         | Por qué #71 podría tocarlo                                                                              |
| ------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `apps/web/package.json`   | `radix-ui`, `lucide-react`, `axe-core` (y `get-nonce`) | Si suma alguna dependencia                                                                              |
| `package-lock.json`       | Lo mismo                                               | Lo mismo. Si chocan, se regenera con `npm install` en la rama que mergea segunda, nunca se edita a mano |
| `apps/web/app/layout.tsx` | Solo con la opción a: montar `StyleNonce` con el nonce | Montar el aviso de RNF-10                                                                               |
| `docs/stack.md`           | Filas de `axe-core` (y `get-nonce`) en › Web           | Si suma alguna dependencia                                                                              |
| `apps/web/README.md`      | `src/components/ui/` y axe                             | `src/lib/`: cliente HTTP y sesión                                                                       |
| `CHANGELOG.md`            | Una entrada en `[Sin publicar]`                        | Su propia entrada                                                                                       |

No toco: `apps/web/app/providers.tsx`, `apps/web/test/setup.ts`, `apps/web/test/msw-server.ts`, `apps/web/src/lib/` salvo `utils.ts`, ni `packages/shared/`.
