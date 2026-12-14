# shadcn/ui en Cartio

## Qué es
- La CLI copia el código de cada componente a `apps/web/src/components/ui/`. Ese código es del repo: se lee, se edita y se responde por él.
- No se actualiza con `npm update`. El comportamiento accesible viene de la librería headless que usa el proyecto (revisá `components.json` antes de agregar uno). No mezcles dos librerías base.
- `components.json` define estilo, alias, archivo CSS e íconos (`lucide-react`).

## Mapeo de variables
docs/design.md mapea los tokens a las variables de shadcn en `:root`: `--primary` = `orange` (texto `ink`), `--destructive` = `error`, `--border` e `--input` = `ink`, `--ring` = `blue`, `--radius` = 12 px.

> Inconsistencia a resolver con el equipo: el mapeo pone `--secondary` en `blue`, pero la tabla de botones dice que **Secundario** es `paper` con texto `ink` y que existe una variante aparte **Azul**. Para los botones, seguí la tabla de componentes; antes de usar `bg-secondary` en otro componente, preguntá cuál de las dos manda.

## Escalera de personalización (de menor a mayor costo)
1. **Tokens** en `globals.css` (antes, en docs/design.md): cambian todo el sistema.
2. **Variantes** en la primitiva (`buttonVariants`): nombres semánticos.
3. **Componentes de la app** que componen primitivas (`MerchantCard`, `StampCardStamps`, `ChipFilter`) en `src/components/` o en la feature, sin tocar `components/ui`.
4. **Editar la primitiva**: se puede, pero con un comentario corto que diga qué se cambió y por qué, para poder comparar con upstream.

Al agregar un componente con la CLI, ajustá su variante por defecto a la mecánica de cartón (docs/design.md › Implementación).

## Button
```tsx
// src/components/ui/button.tsx (extracto)
import { cva, type VariantProps } from "class-variance-authority";

export const buttonVariants = cva(
  [
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border-2 border-ink px-4 py-3",
    "font-sans text-sm font-semibold shadow-md",
    "motion-safe:transition-[transform,box-shadow] motion-safe:duration-[120ms]",
    "hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-lg",
    "active:translate-x-0.5 active:translate-y-0.5 active:shadow-sm",
    "motion-reduce:hover:translate-x-0 motion-reduce:hover:translate-y-0 motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue",
    "disabled:pointer-events-none disabled:bg-sunken disabled:text-ink-muted disabled:shadow-none",
    "aria-disabled:pointer-events-none aria-disabled:bg-sunken aria-disabled:text-ink-muted aria-disabled:shadow-none",
    "[&_svg]:size-5 [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        default: "bg-orange text-ink",          // Primario: uno solo a la vista
        secondary: "bg-paper text-ink",          // Secundario (tabla de docs/design.md)
        blue: "bg-blue text-white",                // navegación hacia afuera, confirmaciones del panel
        destructive: "bg-error text-white",        // siempre con confirmación
      },
      size: {
        default: "",
        caja: "min-h-12",                          // 48 px en la caja del comercio
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export type ButtonVariantProps = VariantProps<typeof buttonVariants>;
```
- `type="button"` por defecto en el componente, para no enviar formularios sin querer.
- Botón solo con ícono: siempre con `aria-label` y el ícono con `aria-hidden="true"`.
- Un link con aspecto de botón sigue siendo un link: `<Link href="/comercios/x" className={buttonVariants({ variant: "secondary" })}>`, o la prop de composición de la librería (`asChild`). Nunca un `<button>` que navega.
- Cargando: `aria-busy="true"` + `aria-disabled="true"`, que mantienen el foco y evitan el doble envío.

## Chips, badges y estados
```tsx
<button
  type="button"
  aria-pressed={active}
  className="min-h-9 rounded-full border-2 border-ink bg-paper px-3 text-sm font-semibold shadow-sm aria-pressed:bg-blue-soft"
>
  {label}
</button>
```
- Un estado nunca se comunica solo con color: "Abierto" lleva punto `success` y texto; "Recompensa lista" lleva texto además del `lime`.
- Máximo tres badges por tarjeta (docs/design.md).

## cn y CVA
```ts
// src/lib/utils.ts
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Los tamaños propios (text-display, text-h1) comparten el prefijo text- con los colores.
// Sin esto, cn("text-h1", "text-ink") puede descartar uno de los dos.
const twMerge = extendTailwindMerge({ extend: { theme: { text: ["display", "h1"] } } });

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
```
- `cn` cuando un `className` externo tiene que poder pisar clases internas; el `className` va al final.
- CVA solo con combinatoria real (variante × tamaño). Para un booleano alcanza `cn("base", active && "bg-blue-soft")`.
- `className` como escape para ajustes de layout del contexto (ancho, alineación), no para reemplazar variantes.

## Accesibilidad sobre los defaults de shadcn
- Reemplazá `outline-none` + `ring` por el outline `blue` de §Button: en forced colors el ring desaparece.
- Targets de 44 px como mínimo (`min-h-11`); 48 px en la caja (`min-h-12`).
- Animaciones de apertura (`data-[state=open]:animate-in`) con `motion-reduce:animate-none`.
- Diálogos siempre con título (visible o visualmente oculto) y descripción; foco inicial y retorno los maneja la primitiva: no los rompas con wrappers.
- Toasts (Sonner) nunca como único lugar de un error que pide una acción.

## Actualizar un componente
En una rama: volver a agregarlo (`npx shadcn add button --overwrite`), comparar con `git diff`, reaplicar los cambios propios comentados y revisar los estados a mano. Nunca sobrescribir sin diff.
