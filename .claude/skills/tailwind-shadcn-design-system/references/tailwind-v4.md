# Tailwind CSS v4 en Cartio

## Entrada CSS-first
Todo vive en `apps/web/src/styles/globals.css` (el bloque completo está en docs/design.md › Implementación):
```css
@import "tailwindcss";
@theme inline { /* --font-display, --font-sans y --font-mono desde las variables de next/font */ }
@theme { /* tokens de docs/design.md */ }
:root { /* variables que leen los componentes de shadcn */ }
```
- Sin `tailwind.config.js`: en v4 no se detecta solo y no hace falta.
- Las fuentes se cargan con `next/font/google` en `app/layout.tsx` (ADR 0013): Next las sirve desde el propio sitio, así el navegador no habla con el CDN de Google. Sus variables (`--font-bricolage`, `--font-inter`, `--font-space-mono`) alimentan los tokens en `@theme inline`.

## @theme, @theme inline y :root
| Caso | Dónde |
|---|---|
| Token con valor literal que debe generar utilities (`--color-orange`, `--shadow-md`, `--radius-md`, `--text-h1`) | `@theme { … }` |
| Token que referencia otra variable y tiene que respetar el scope | `@theme inline { --color-x: var(--x); }` |
| Variable de runtime que no necesita utility (`--progreso`, alto del header) | `:root` o el scope del componente |

Hoy Cartio no tiene temas por subárbol ni modo oscuro, así que `@theme` con literales alcanza. Si un día se agrega un tema, los tokens que referencian variables pasan a `@theme inline`; sin `inline`, redefinir la variable en un subárbol no tiene efecto.

## Capas
Tailwind v4 emite `@layer theme, base, components, utilities`.
- El CSS sin capa le gana a cualquier capa, sin importar la especificidad. Por eso el CSS propio va en `@layer base` (elementos) o `@layer components` (integración con terceros), y el de terceros se importa dentro de una capa.
- `!important` solo como último recurso; en v4 el modificador va al final (`bg-orange!`).
- Detalle de capas, Leaflet y CSS propio: `css-architecture-engineering`.

## Detección de clases
- v4 escanea el proyecto solo (ignora `node_modules`, binarios y lo que está en `.gitignore`).
- Si `packages/shared` llega a exportar componentes con clases, se agrega `@source "../../../packages/shared/src";`.
- No hay `safelist`: las clases que no aparecen escritas no existen.

```tsx
// ✗ Tailwind no puede generar esto
<span className={`bg-${color}`} />

// ✓ mapa a clases completas, detectables y tipadas
const statusRedemption = {
  pending: "bg-orange-soft text-ink",
  delivered: "bg-lime text-ink",          // lima: es una recompensa
  expired: "bg-sunken text-ink-muted",
} as const satisfies Record<RedemptionStatus, string>;

// ✓ valor de runtime → variable CSS (la cuenta regresiva del QR, RN-03)
<div
  className="h-2 w-(--restante) rounded-full border-2 border-ink bg-blue"
  style={{ "--restante": `${(seconds / 60) * 100}%` } as React.CSSProperties}
  role="progressbar" aria-label="Tiempo para usar el código" aria-valuenow={seconds} aria-valuemin={0} aria-valuemax={60}
/>
```

## Valores arbitrarios
Válidos para restricciones únicas: el `text-[28px]` del contador es parte del sistema (docs/design.md). Si un valor arbitrario aparece en un segundo componente, va a `@theme`, después de agregarlo a docs/design.md.

## @utility, @custom-variant, @apply
- `@utility` para primitivas CSS de propósito único que Tailwind no trae (ocultar scrollbar en los chips con scroll horizontal). Nunca utilities de negocio (`merchant-card`): eso es un componente.
- `@custom-variant` para estados semánticos que se repiten.
- `@apply` solo para HTML que no controlás (popups de Leaflet) o estilos base. No para recrear `.btn` o `.card`: para eso están los componentes.

## Variantes de estado (antes que JavaScript visual)
| Estado | Variante |
|---|---|
| Hover (solo dispositivos con hover en v4), presionado, foco | `hover:`, `active:`, `focus-visible:` |
| Depende del padre | `group` / `group/card` + `group-hover/card:` |
| Depende de un hermano anterior | `peer` + `peer-checked:` |
| Depende de descendientes | `has-[…]:`, `has-checked:` |
| Error después de que el usuario interactuó | `user-invalid:` (no `invalid:`, que marca el error antes de escribir) |
| Estado accesible | `aria-invalid:`, `aria-expanded:`, `aria-selected:`, `aria-disabled:`, `aria-current:` |
| Primitivas headless | `data-[state=open]:`, `data-disabled:` |
| Touch vs mouse | `pointer-coarse:`, `pointer-fine:` |
| Movimiento | `motion-safe:`, `motion-reduce:` |

Un solo dueño del estado: si `aria-expanded` ya lo dice, no agregues `data-open`. Nada de `onMouseEnter` para cambiar colores.

## Responsive
Orden de decisión: layout intrínseco → container query → breakpoint de viewport.
```tsx
<article className="@container/tarjeta rounded-md border-2 border-ink bg-paper p-4 shadow-md">
  <div className="flex flex-col gap-3 @sm/tarjeta:flex-row">
    <img className="size-12 rounded-full border-2 border-ink object-cover" alt="" />
    <div className="min-w-0">{/* min-w-0: el nombre largo se corta en vez de desbordar */}</div>
  </div>
</article>
```
- Pantallas del cliente: márgenes `px-4`, contenido de hasta 480 px centrado en escritorio (`mx-auto max-w-[480px]`).
- Panel del comercio: grilla de 12 columnas desde 1024 px (`lg:grid-cols-12`).
- Breakpoints de viewport para decisiones de página; container queries para componentes reutilizables (la misma tarjeta en el listado y en la tarjeta flotante del mapa).
- `gap` en lugar de `space-*` (en v4 cambió su selector y falla con hijos condicionales).
- Propiedades lógicas (`ms-`, `me-`, `ps-`, `pe-`, `text-start`) por defecto.

## Tooling (proponer, no instalar sin confirmación)
- `prettier-plugin-tailwindcss` con `tailwindStylesheet: "./src/styles/globals.css"` y `tailwindFunctions: ["cn", "cva"]`: ordena las clases solo.
- Un lint de clases compatible con v4 (clases desconocidas o en conflicto).
- Tailwind CSS IntelliSense en el editor.
