---
name: tailwind-shadcn-design-system
description: Estilos de la web de Cartio con Tailwind CSS v4 y shadcn/ui sobre el sistema neobrutalista de docs/design.md — tokens en @theme (crema, tinta, naranja, azul, lima, sombras duras, radios), mapeo a las variables de shadcn, detección de clases (nada interpolado), variantes de estado (hover que sube, active que baja, focus-visible, aria-*, data-[state]), container queries, CVA y cn, personalizar y actualizar componentes de src/components/ui, accesibilidad de foco y targets de 44 px. Usala siempre que escribas o revises clases de Tailwind, agregues o modifiques un componente de shadcn, toques globals.css o decidas cómo se ve algo en apps/web, aunque el pedido solo diga "botón", "tarjeta", "que se vea bien" o "estilos".
---

# Tailwind v4 y shadcn/ui en Cartio

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `.agents/rules/web.md`, `docs/design.md` o `docs/adr/`, mandan esos. **docs/design.md es la fuente de verdad visual**: esta skill dice cómo llevarlo a código, no qué colores usar.

Prioridades: correctitud → accesibilidad → consistencia → reutilización → simplicidad.

## 0. El sistema en una pantalla
- **Pieza de cartón:** `border-2 border-ink shadow-md` en reposo; `hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-lg`; `active:translate-x-0.5 active:translate-y-0.5 active:shadow-sm`; transición de 120 ms solo sobre `transform` y `box-shadow`; con `motion-reduce` no hay desplazamiento.
- **Color con significado:** `orange` = acción (texto encima siempre `ink`), `blue` = navegación, selección y foco (texto encima siempre blanco), `lime` = recompensa (solo sellos y recompensas), `mustard` = puntuación, `error` = destructivo. Un solo color fuerte por pantalla; el resto es `cream`, `paper` y `ink`.
- **Superficies:** fondo `bg-cream`, tarjetas e inputs `bg-paper`, secundarias `bg-sunken`; divisores internos `border-line-muted`.
- **Radios:** `rounded-sm` (chips e inputs), `rounded-md` (botones y tarjetas), `rounded-lg` (hojas y cartón de sellos), `rounded-full` (sellos y marcadores).
- **Tamaños:** mobile primero a 375 px; áreas táctiles de 44 px o más (48 px en la caja del comercio); inputs a 16 px o más.
- **Solo tema claro:** el tema oscuro no está definido (docs/design.md › Pendiente). No agregues clases `dark:`.

## 1. Reglas duras
- Clases estáticamente detectables: nunca `bg-${color}`. Mapeá el estado a strings completos con `as const satisfies Record<…>`, o usá una variable CSS para valores de runtime.
- Nunca hex, sombras difusas, degradados ni transparencias en componentes: solo los tokens. Un valor arbitrario que se repite es un token que falta en docs/design.md (proponelo ahí primero).
- Variantes semánticas (`variant="blue"`), no `className` con colores para casos normales.
- Foco visible en todo control: anillo de 2 px en `blue`, separado 2 px (`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue`). El outline sobrevive a forced colors; un `ring` solo, no.
- Componentes reutilizables sin margen externo: el padre maneja el espacio con `gap`.
- HTML semántico primero: Tailwind nunca justifica un `div` en lugar de un `button`, un `a` o una `table`.
- Las primitivas de `src/components/ui/` no tienen lógica de features.
- Una dependencia nueva de UI (plugins, librerías de animación) se propone y se confirma antes de instalar.

## 2. Árbol de decisión
```
¿Hay utility?                                   → utility
¿Value único y justificado?                     → arbitrario [..] o (--var)
¿Value de runtime (progreso, posición)?         → variable CSS + style
¿Decisión visual que se repite?                 → token en @theme (antes, en docs/design.md)
¿Depende del padre/hermano/status accesible?    → group / peer / has-* / aria-* / data-[state]
¿Depende del espacio del component?            → container query (@container)
¿UI reutilizable?  → ¿existe en shadcn? → shadcn add + ajustar a la mecánica de stampCard
                   → si no, component own en components/
¿Varias intenciones × tamaños?                  → variantes con CVA
¿CSS de terceros (Leaflet) o lo que las utilities complican? → css-architecture-engineering
```

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/tailwind-v4.md](references/tailwind-v4.md) | `@theme`, `@theme inline`, capas, detección de clases, `@utility`, variantes de estado, responsive y container queries, tooling |
| [references/shadcn.md](references/shadcn.md) | Mapeo de variables, escalera de personalización, variantes de Button y chips, `cn` y CVA, accesibilidad, actualizar componentes |
| [references/quality.md](references/quality.md) | Antipatrones, estados que cubrir y Definition of Done |

Skills relacionadas: `css-architecture-engineering` (CSS fuera de las utilities), `ux-laws-react` (decisiones de UX), `react-interface-engineering` (componentes), `impeccable` (diseño y crítica visual), `modern-web-guidance` (APIs nuevas de CSS y HTML).
