# Sistema de diseño

Cartio es neobrutalista con buenos modales: bordes de tinta, sombras duras y color a pleno, pero sobre un fondo crema, con mucho aire y un solo color fuerte por pantalla. Lo brutal da personalidad y lo minimalista da elegancia. Este documento define colores, tipografías, tamaños, bordes, sombras y los componentes clave de la app. En el código, los valores viven una sola vez en `apps/web/src/styles/globals.css` (bloque al final).

**Qué manda en cada cosa.** Este documento manda en **tokens y componentes**: colores, tipografías, tamaños, bordes, sombras y cómo se construye cada componente. El artefacto [Cartio — diseño del MVP](https://claude.ai/artifact/PzySaKuh9pctYKXTCSEFTz) manda en **pantallas y flujos**: qué hay en cada pantalla, sus textos, sus estados y la navegación. [`screens.md`](screens.md) lo describe tablero por tablero, con sus diferencias con lo implementado.

## Principios

1. **La tinta manda.** Todo control y toda tarjeta tiene borde `ink` de 2px (`stroke`) y sombra dura en `ink`. Nada de sombras difusas, degradados ni transparencias, salvo el fondo del diálogo (`bg-ink/50`) y controles de utilidad puntuales como el botón ghost de contraer/expandir en `WorkspaceSidebar` (`border-transparent bg-transparent`).
2. **Un color fuerte por pantalla.** El 60 % de la pantalla es `cream` y `paper`, el 30 % `ink`, y el 10 % un solo color de acción. Si hay dos botones naranja a la vista, uno sobra.
3. **El color significa algo.** `orange` es acción, `blue` es navegación y selección, `lime` es recompensa, `mustard` es puntuación. Ningún color se usa "porque queda lindo".
4. **Aire antes que adornos.** Márgenes de `space-4` como mínimo, separación de `space-6` entre tarjetas, y texto que nunca baja de 12px.
5. **Primero el celular.** Se diseña a 375px de ancho; las áreas táctiles miden al menos 44px de alto.

## Color

| Token | Valor | Para qué | Texto encima |
| --- | --- | --- | --- |
| `cream` | #fff6e9 | Fondo de la app | `ink` (17,6:1) o `ink-muted` (6,8:1) |
| `paper` | #ffffff | Tarjetas, inputs, diálogos | `ink` |
| `sunken` | #f6eddc | Superficies secundarias | `ink` o `ink-muted` (6,2:1) |
| `ink` | #111111 | Texto, bordes, sombras | — |
| `orange` | #ff6125 | Acción principal, marca | **solo `ink`** (6,3:1) |
| `blue` | #375ac7 | Enlaces (como texto sobre `cream`, 5,7:1), selección, pin del mapa, foco | **solo blanco** (6,1:1) |
| `mustard` | #d7b324 | Estrellas y puntuación | `ink` (9,3:1) |
| `lime` | #cdf546 | Sello obtenido, recompensa destacada activa o recompensa disponible | `ink` (15:1) |
| `error` | #b42318 | Errores y acciones destructivas; como texto sobre `cream` (6,1:1) | blanco (6,6:1) |
| `ink-muted` | #5c5650 | Texto secundario: distancias, horarios, metadatos | — |
| `line-muted` | #e6dccb | Divisores dentro de tarjetas y listas (nunca bordes de controles) | — |
| `orange-soft` | #ffe1d3 | Hover y avisos de la marca | `ink` |
| `blue-soft` | #dfe5fb | Chips de filtro activos, burbujas del asistente | `ink` |
| `success` | #1a7f37 | Texto de confirmación ("Sumaste un sello") sobre `cream` (4,7:1) | — |
| `focus` | = `blue` | Anillo de foco de teclado | — |

Los tokens son código y van en inglés (ADR 0009). En conversaciones de diseño se pueden seguir usando los nombres originales en español como alias: crema = `cream`, papel = `paper`, hundido = `sunken`, tinta = `ink`, tinta suave = `ink-muted`, línea suave = `line-muted`, naranja = `orange`, naranja suave = `orange-soft`, azul = `blue`, azul suave = `blue-soft`, mostaza = `mustard`, lima = `lime`, éxito = `success`, foco = `focus`, borde = `stroke`, borde grueso = `stroke-thick`. En el código solo aparece el nombre en inglés.

Reglas que se rompen fácil:

- **Nunca texto blanco sobre `orange`** (3,0:1) **ni texto `orange` sobre `cream`** (2,8:1). Los enlaces van en `blue`.
- **Nunca texto `ink` sobre `blue`** (2,8:1).
- `lime` se reserva para la recompensa: si aparece en otro lado, el usuario deja de leerla como "ganaste".
- Naranja y azul se distinguen también por luminosidad, así que funcionan para personas con daltonismo.

## Tipografía

Tres familias de Google Fonts, cargadas con `next/font/google` (ADR 0013): Next las descarga en el build y las sirve desde el propio sitio, así el navegador nunca habla con el CDN de Google. Además las precarga y ajusta la fuente de respaldo a las mismas medidas, para que el texto no salte al cargar.

```tsx
// app/layout.tsx
import { Bricolage_Grotesque, Inter, Space_Mono } from 'next/font/google';

const display = Bricolage_Grotesque({ subsets: ['latin'], weight: ['700', '800'], variable: '--font-bricolage' });
const sans = Inter({ subsets: ['latin'], variable: '--font-inter' });
const mono = Space_Mono({ subsets: ['latin'], weight: ['400', '700'], variable: '--font-space-mono' });

// <html lang="es" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
```

- **Bricolage Grotesque** (`display`): títulos y logotipo, pesos 700–800, interletrado negativo. Tiene el carácter del neobrutalismo sin ser tosca.
- **Inter** (`sans`): todo el texto de lectura y la interfaz. Legible a 12px y con números tabulares (`font-variant-numeric: tabular-nums`).
- **Space Mono** (`mono`): precios, contadores, códigos de canje y la cuenta regresiva del QR. Es el guiño "ticket de caja".

Escala (celular): `display` 40px · `h1` 32px · `h2` 24px · `h3` 20px · `body-lg` 18px · `body` 16px · `body-sm` 14px · `label` 14px semibold · `caption` 12px. En escritorio, `display` y `h1` suben un paso (48px y 40px); el resto queda igual. Mono: `price` 16px bold · `contador` 28px bold con interletrado 0,08em · `mono-sm` 12px.

| Estilo | Clase de Tailwind | Familia y peso |
| --- | --- | --- |
| `display` | `text-display` (definida en `@theme`) | `font-display font-extrabold tracking-tight` |
| `h1` | `text-h1` (definida en `@theme`) | `font-display font-extrabold` |
| `h2` | `text-2xl` | `font-display font-bold` |
| `h3` | `text-xl` | `font-display font-bold` |
| `body-lg` | `text-lg` | `font-sans` |
| `body` | `text-base` | `font-sans` |
| `body-sm` | `text-sm` | `font-sans` |
| `label` | `text-sm` | `font-sans font-semibold` |
| `caption` | `text-xs` | `font-sans font-medium` |
| `price`, `contador`, `mono-sm` | `text-base`, `text-[28px]`, `text-xs` | `font-mono font-bold` (`mono-sm` sin bold) |

Reglas: un solo `h1` por pantalla; títulos en minúscula inicial ("Cerca tuyo", no "CERCA TUYO"); los inputs siempre a 16px o más (si no, iOS hace zoom al tocarlos); el logotipo "cartio" de la barra siempre en minúscula (excepción: el wordmark decorativo de cierre en `AppFooter` usa `Cartio` con mayúscula inicial, `#412`).

## Bordes, sombras y movimiento

La mecánica neobrutalista de Cartio es física: los elementos son piezas de cartón que se levantan y se aprietan.

Grosores: `stroke` = 2px (`border-2`) en todo control y tarjeta; `stroke-thick` = 3px (`border-3`) en el cartón de sellos, el QR y el marcador seleccionado.

- **Reposo:** borde `stroke` (2px `ink`) + `shadow-md` (4px 4px 0).
- **Hover** (solo con mouse): la pieza sube: `translate(-2px, -2px)` + `shadow-lg`.
- **Presionado:** la pieza baja: `translate(2px, 2px)` + `shadow-sm`.
- **Deshabilitado:** fondo `sunken`, texto `ink-muted`, sin sombra.
- **Foco de teclado:** anillo de 2px en `focus` (azul), separado 2px del borde.
- Transiciones de 120 ms solo sobre `transform` y `box-shadow`; con `prefers-reduced-motion` no hay desplazamiento, solo cambia la sombra.

Radios: `radius-sm` (6px) en chips e inputs, `radius-md` (12px) en botones y tarjetas, `radius-lg` (20px) en hojas y el cartón de sellos, `radius-full` en sellos y marcadores. Los radios suaves son lo que separa a Cartio del brutalismo crudo de esquinas rectas.

## Espaciado y layout

Grilla de 4px: `space-1` 4 · `space-2` 8 · `space-3` 12 · `space-4` 16 · `space-6` 24 · `space-8` 32 · `space-12` 48. Coinciden con la escala de Tailwind: `space-4` es `p-4`, `gap-4`, `m-4` (16px).

- Pantallas del cliente: márgenes laterales de `space-4`, ancho máximo de contenido de 480px centrado en escritorio. Los textos largos de lectura (términos y privacidad) llegan a 720px (`max-w-180`), para un largo de línea cómodo; en el celular ocupan el ancho como las demás.
- **Sin scroll horizontal de la página** entre 320 y 1440 px (`#444`). Toda grilla que define columnas desde un breakpoint las define también para el celular (`grid grid-cols-1 lg:grid-cols-2`): sin columna base, la implícita es `auto` y crece con su contenido. `test/responsive-grids.test.ts` verifica las clases y `e2e/responsive.spec.ts`, el ancho real de las pantallas públicas. No se tapa con `overflow-x` en `body`.
- **Bandas a sangre de la portada:** mismo margen que `SectionBand` (`px-4` y contenido de `max-w-6xl`). Las de dos mitades calculan el margen con `100cqw` sobre un `@container`, no con `100vw`, que cuenta la barra de scroll.
- Panel del comercio: grilla de 12 columnas desde 1024px; en la caja (tablet), botones de al menos `space-12` (48px) de alto.
- Tarjetas: padding `space-4`, separación `space-6`.

## Íconos

`lucide-react`, que ya viene con shadcn/ui: trazo de 2px (el mismo grosor que los bordes), 20px dentro de botones y 24px en navegación, siempre en `ink` o en el color del texto que acompañan. Sin íconos rellenos ni emojis en la interfaz, con dos excepciones: la estrella `mustard` de la puntuación y el corazón del favorito marcado, relleno `orange` (sin marcar es de trazo `ink`). En los dos, el estado también se dice con texto o con `aria-pressed`, no solo con el relleno.

## Logo

El ícono de Cartio es un sombrero de cocinero sobre un pin de ubicación, en `cream` sobre `orange`: la cocina y el lugar en una sola pieza. Una forma, un color de fondo y uno de trazo: se lee igual a 512 px que a 16 y a 48 px.

<img src="../apps/web/public/icons/icon.svg" alt="Ícono de Cartio" width="160">

- **Fuente:** [`apps/web/public/icons/icon.svg`](../apps/web/public/icons/icon.svg). El cuadrado `orange` lleva el borde de `ink` y la sombra dura de los botones (`stroke-thick` y `shadow-md`, en la proporción de 512 px), con el dibujo en `#f6eddc`, el mismo valor que `sunken` y distinto del `cream` de la página.
- **Maskable:** [`icon-maskable.svg`](../apps/web/public/icons/icon-maskable.svg) va naranja a sangre, sin borde ni sombra (el sistema lo recorta), con el dibujo dentro de la zona segura del 80 %.
- **PNG** (`apps/web/public/icons/`): `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` y `apple-touch-icon.png` de 180 px, este último a sangre porque iOS no admite transparencia y redondea solo. `apps/web/app/icon.svg` (copia de `icon.svg`) es el favicon.
- **Sobre `ink`** el borde y la sombra se confunden con el fondo y queda el cuadrado naranja con el dibujo; sobre `cream` se ve completo. En los dos se lee a 16 y 48 px.
- Al cambiar el ícono se reemplazan esos archivos y los PNG se generan del SVG (con `sharp`, por ejemplo), no se dibujan aparte.

Logotipo: "cartio" en Bricolage Grotesque 800, minúscula, interletrado -0,03em, en `ink`. La barra de la app los usa juntos, el ícono a 32 px y el logotipo al lado, como un solo enlace al inicio con el nombre accesible "Cartio, inicio". Excepción (`#412`): el wordmark decorativo de cierre en `AppFooter` (`aria-hidden="true"`) va como `Cartio` con mayúscula inicial, interletrado `-0,04em` y color `orange` sobre `ink`.

El borrador generado con IA ([`cartio-icono-borrador-ia.png`](assets/cartio-icono-borrador-ia.png)) y la propuesta simplificada ([`cartio-icono-propuesta.svg`](assets/cartio-icono-propuesta.svg)) quedan como historia del proceso: ya no son el ícono de la app.

## Voz

Rioplatense y breve, de vos: "Sumaste un sello", "Te faltan 3 para el café gratis", "No encontramos asado cerca tuyo todavía". Sin signos de exclamación dobles ni emojis en la interfaz.


## Componentes

Cada componente se construye sobre shadcn/ui (o HTML propio) aplicando las reglas de arriba. Los componentes se ven armados, pantalla por pantalla, en el artefacto [Cartio — diseño del MVP](https://claude.ai/artifact/PzySaKuh9pctYKXTCSEFTz), descrito en [`screens.md`](screens.md).

### Botón

El botón de Cartio es una pieza de cartón: borde de tinta, sombra dura, sube al pasar el mouse y se hunde al tocarlo.

| Variante | Fondo | Texto | Cuándo |
| --- | --- | --- | --- |
| Primario | `orange` | `ink` | La acción principal de la pantalla. Uno solo a la vista. |
| Secundario | `paper` | `ink` | Acciones alternativas ("Ver menú", "Cancelar"). |
| Azul | `blue` | blanco | Navegación hacia afuera ("Cómo llegar") y confirmaciones del panel. |
| Destructivo | `error` | blanco | Borrar, quitar, cancelar un canje. Siempre con confirmación. |

- Alto mínimo 44px (48px en la caja del comercio), padding `space-3` × `space-4`, texto `label`.
- Reposo `shadow-md`; hover `translate(-2px, -2px)` + `shadow-lg`; presionado `translate(2px, 2px)` + `shadow-sm`; foco anillo `focus`.
- Deshabilitado: fondo `sunken`, texto `ink-muted`, sin sombra.
- Ícono de lucide a 20px a la izquierda del texto, separado `space-2`. Nunca un botón solo con ícono sin `aria-label`.
- En shadcn/ui: variante `default` = Primario, `secondary` = Secundario, `destructive` = Destructivo; agregar la variante `blue`.

### Accesibilidad (RNF-05)

- El primer Tab de la app es "Saltar al contenido" (`SkipLink`, en `AppShell`): solo se ve con foco y lleva al `main`.
- Cada pantalla tiene un solo `h1`, también cargando y con error, sin saltos de nivel; cada `nav` tiene un nombre distinto.
- Todo control mide 44 px o más. Se exceptúan los enlaces dentro de un texto y los créditos del mapa (WCAG 2.5.8).
- El nombre accesible de un botón incluye su texto visible (WCAG 2.5.3): sin `aria-label` que repita o recorte una tarjeta con título y descripción.
- `npm run test:e2e -w apps/web` lo revisa en Chrome con axe. No reemplaza probar con un lector de pantalla.

### Badges y chips

Badges y chips marcan tipo de comercio, estado, etiquetas de productos y filtros; siempre con borde de tinta y texto corto.

- **Badge** (`caption`, radio `radius-sm`): tipo de comercio en `paper`, etiquetas de producto (SIN TACC, vegano) en `sunken`. "Abierto" lleva un punto `success`; "Cerrado" va en `ink-muted` con el candado `Lock`, que la variante `closed` rinde sola como la variante `open` rinde su punto.
- **Íconos de badges y chips**: todo ícono es decorativo (`aria-hidden`) y va a la izquierda del texto; nunca reemplaza al texto. En chips miden **16px** (lo impone `Chip` con `[&_svg]:size-4`) y en badges **14px** (`size-3.5`, lo impone `Badge`): el texto del badge es `caption` de 12px y un ícono más grande lo desproporciona. Los íconos de tipo de comercio salen de un único mapa `MERCHANT_TYPE_ICONS` en `src/lib/merchant-labels.ts`, `satisfies Record<MerchantType, LucideIcon>` para que un tipo nuevo sin ícono no compile: `restaurant` → `UtensilsCrossed`, `cafe` → `Coffee`, `ice_cream_shop` → `IceCreamCone`, `fast_food` → `Hamburger`, `bakery` → `Croissant`. "Nuevo" (del comercio y del producto público, RN-14) lleva `BadgePlus`; en el editor de menú del dueño, el badge temporal `"Nuevo"` (`bg-blue-soft`, sin ícono) marca únicamente el producto recién creado en sesión. El texto "Tipo · distancia" y el renglón del precio de la tarjeta no llevan ícono porque no son chip ni badge. En la ficha, el estado cerrado de la línea de horarios lleva el candado en lugar de un punto gris; el abierto conserva el punto `success`.
- **Chip de filtro** (`label`, radio `radius-full`, `shadow-sm`): `paper` sin seleccionar, `blue-soft` seleccionado. Toda el área es tocable, mínimo 44px de alto (RNF-05) con 8px de margen alrededor.
- **Chip quitable**: un filtro ya aplicado, en `blue-soft` con "✕" al final ("Heladería ✕"). Tocarlo lo quita.
- **Recompensa**: la variante `reward` usa `lime` para la recompensa destacada activa de una tarjeta y para "Recompensa lista" cuando el cliente ya puede canjear. La recompensa destacada no significa que el cliente tenga sellos suficientes.
- Máximo tres badges por tarjeta; si hay más, se muestran en la ficha.
- En código (`src/components/ui/chip.tsx`): `Chip` es un botón de alternancia con `selected`, que se anuncia con `aria-pressed`; `RemovableChip` se lee "Quitar filtro: Heladería" (el verbo se cambia con `removeLabel`); `chipVariants` le da el mismo aspecto a un enlace, como los chips de categorías del menú, que llevan a su sección (en `< lg`; desde `lg` van en `WorkspaceSidebar`).

### Campo de formulario

Un campo de formulario es etiqueta, input y texto de ayuda, apilados con `space-1` entre sí.

- Input en `paper` con borde `stroke` en `ink`, radio `radius-sm`, padding `space-3`, alto mínimo 44px, texto `body` a 16px (nunca menos: iOS hace zoom).
- Etiqueta siempre visible arriba en `label`; el placeholder solo da un ejemplo, nunca reemplaza la etiqueta.
- Foco: anillo `focus` + `shadow-sm`.
- Error: borde y texto de ayuda en `error`, con el mensaje que dice cómo arreglarlo ("Tiene que tener al menos 10 caracteres"), y `aria-invalid` en el input.
- Los mismos esquemas Zod del back validan el formulario (React Hook Form + `@hookform/resolvers`).
- Casilla de verificación: `<input type="checkbox">` nativo de 20px (`size-5`) con `accent-orange` en la aceptación de términos del registro (`register-form.tsx`); en los formularios de los paneles operativos (perfil, menú y programa de sellos del dueño) se usan casillas y switches nativos de 16px (`size-4`) con `accent-blue`. Siempre dentro de una etiqueta clickeable de al menos 44px de alto (`min-h-11`); el error se anuncia con `Field`, como en un input. Si hacen falta varias reutilizables, se arma un `Checkbox`.
- En código (`src/components/ui/field.tsx`): `Field` conecta sus partes solo. `<Field error={errors.email?.message}><FieldLabel>…</FieldLabel><Input /><FieldDescription>…</FieldDescription><FieldError /></Field>` genera el `id` del input, apunta `aria-describedby` a la ayuda y, si hay error, también al mensaje, y pone `aria-invalid`. Sin `error` no hay nodo de error. Un `Input` fuera de un `Field` funciona igual, con sus propios `aria-*`.

### Diálogo

Un diálogo interrumpe para pedir una decisión puntual (confirmar un borrado, avisar un cambio). Es la misma pieza de cartón, flotando sobre un fondo de tinta.

- Fondo de tinta a 50 % (`bg-ink/50`), que deja ver la pantalla sin distraer. Superficie `paper`, borde `stroke`, radio `radius-lg`, `shadow-lg`, padding `space-4`, ancho máximo 480px y 16px de margen a cada lado en el celular.
- Siempre con título (un `h2`, con el estilo de `h3`) y descripción; el título y la descripción quedan conectados con el diálogo (`aria-labelledby` y `aria-describedby`) y el diálogo lleva `aria-modal`.
- Botón "Cerrar" arriba a la derecha, de 44px, con `aria-label`. También cierra con Escape; el foco vuelve al botón que lo abrió.
- Mientras está abierto, el foco no sale del diálogo (Tab da la vuelta) y la página de fondo no se desplaza.
- Los botones de acción van en el pie. En pantallas anchas, en fila a la derecha, con "Cancelar" (secundario) antes del primario o destructivo. En el celular se apilan y la acción principal queda arriba (`DialogFooter` invierte la columna).
- Abre con un fundido de 150 ms, solo si el usuario no pidió reducir el movimiento; al cerrar desaparece sin animación.
- En código (`src/components/ui/dialog.tsx`): Radix Dialog con `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter` y `DialogClose`. Al trabar el scroll, Radix inserta un `<style>`; el nonce de la CSP le llega por `StyleNonce` (`src/components/style-nonce.tsx`, montado en `app/layout.tsx`), así que no hace falta `'unsafe-inline'`.

### Hoja inferior

La hoja inferior junta opciones que no entran en la pantalla (los filtros, una denuncia) sin sacar al usuario de donde está. En el celular sale desde abajo; desde `sm` es un diálogo centrado.

- El mismo fondo de tinta al 50 % del diálogo. Superficie `paper`, borde `stroke`, `shadow-lg`, radio `radius-lg` solo arriba y alto máximo del 85 % de la pantalla.
- Una manija de 32 × 4 px en `ink-muted`, centrada arriba. Es solo una señal: la hoja se cierra con Escape, tocando el fondo o con "Cancelar", no arrastrándola.
- Título en `h2` a la izquierda y, si hace falta, una acción como enlace a la derecha ("Limpiar"). El contenido se desplaza solo; las acciones quedan fijas al pie, en fila: Secundario a la izquierda ("Cancelar") y Primario a la derecha ("Ver comercios"), separadas del contenido por una línea `line-muted`.
- Foco, Escape, trampa de foco y vuelta del foco al disparador, como en el diálogo.
- Sube en 200 ms solo si el usuario no pidió reducir el movimiento.
- En código (`src/components/ui/bottom-sheet.tsx`): `BottomSheet`, `BottomSheetTrigger`, `BottomSheetContent`, `BottomSheetHeader`, `BottomSheetTitle`, `BottomSheetDescription`, `BottomSheetBody`, `BottomSheetFooter` y `BottomSheetClose`, sobre el Dialog de Radix y el mismo `DialogOverlay`.

### Asistente flotante

El asistente (#269) se abre sobre cualquier pantalla del cliente, sin ocupar un lugar en la navegación. Código en `src/components/assistant/`: `AssistantPanel` (botón y panel), `AssistantProvider` (la conversación, por encima de las pantallas) y `AssistantProgress`.

- **Botón flotante:** `fixed` abajo a la derecha, 16 px por encima de la barra inferior (`--bottom-nav-offset`) en el celular y a 24 px de los bordes desde `md`. Es la misma pieza de cartón que el botón Primario: `orange`, borde `stroke`, `shadow-md`, hover que sube y active que baja. En el celular, círculo de 56 px con el ícono de chat de 24 px y `aria-label` "Preguntar al asistente"; desde `md`, píldora de 48 px de alto con el ícono y "Preguntar". La clase `assistant-launcher` lo engancha con `globals.css`: se oculta con un campo enfocado en pantallas táctiles, como la barra inferior, y sube 44 px si hay un mapa de Leaflet en pantalla, para no tapar la atribución. Se oculta mientras el panel está abierto.
- **Panel en el celular:** la hoja inferior del sistema, modal, con fondo de tinta, manija y subida de 200 ms; alto fijo del 85 % para la conversación (la invitación al visitante usa solo lo que necesita). Superficie `cream`; encabezado `paper` con borde inferior `stroke`.
- **Panel en escritorio (desde `md`):** no modal y sin fondo, para seguir usando la página. 400 px de ancho y hasta 620 px de alto (o el alto de la ventana menos 96 px), a 24 px de los bordes, con borde `stroke`, radio `radius-lg` y `shadow-lg`. Entra con un fundido de 150 ms que sube 8 px. Tocar afuera no lo cierra; Escape y ✕, sí.
- **Línea de progreso:** fondo `sunken`, sin borde ni sombra, como el esqueleto de carga: es contenido secundario, no una tarjeta. Indicador de 16 px que gira (solo con movimiento permitido), el texto en `body-sm` `ink-muted` y "Cancelar" como enlace de 44 px de alto. "Ver pasos" / "Ocultar pasos" lleva `aria-expanded` y un chevron que gira. Al terminar, el indicador pasa a una tilde y el texto a un resumen.
- **Recomendación:** tarjeta-fila `interactive` con padding de 12 px, entera un enlace. A la izquierda, el número en `mono` y las iniciales en un círculo de 40 px; a la derecha, el nombre en hasta dos líneas y los datos en `caption`. Las tarjetas se apilan con 12 px entre sí y conservan la entrada escalonada de #264.
- **Compositor:** fijo al pie del panel, con borde superior `stroke`; botón Primario de ícono de 44 px.

### Barra segmentada

Dos o tres opciones del mismo nivel en una caja con borde `stroke` y radio `radius-md`. La activa va en `ink` con texto `paper`; las otras en `paper`. Cada opción mide al menos 44px de alto. El anillo de foco `blue` contrasta 3,1:1 con `ink`.

- **Pestañas** ("Menú | Reseñas (38)", "Lista | Mapa"): cambian lo que se ve en la misma pantalla. Son pestañas accesibles (`tablist`, `tab`, `tabpanel`) y se recorren con las flechas. Si la pestaña tiene que quedar en la URL, la pantalla la controla.
- **Enlaces** ("Iniciar sesión | Crear cuenta"): llevan a otra ruta. Son enlaces dentro de un `nav`, con `aria-current="page"` en el actual; no son pestañas.
- En código (`src/components/ui/segmented-control.tsx`): `SegmentedTabs`, `SegmentedTabsList`, `SegmentedTabsTrigger` y `SegmentedTabsContent` (Tabs de Radix); `SegmentedNav` y `SegmentedNavLink` (con `current` y `asChild` para el `Link` de Next).

### Banner de estado

Un banner avisa algo sobre la pantalla sin interrumpirla: un error al enviar, un paso que falta, algo que salió bien. Siempre lleva ícono y texto; nunca depende solo del color.

| Tono | Fondo | Borde | Ícono | Cuándo |
| --- | --- | --- | --- | --- |
| `info` | `orange-soft` | `ink` | info | Datos de la marca ("Es de un solo uso…") |
| `neutral` | `sunken` | `ink` | info | Información sin urgencia ("No tenemos tu ubicación…") |
| `success` | `paper` | `success`, `shadow-md` en `success` | tilde en `success` | Algo salió bien |
| `plain` | `paper` | `ink` | info, o el que se elija | Aviso sobre la pantalla, sin énfasis ("Ubicación activada…" en `05-sello-mobile`) |
| `warning` | `blue-soft` | `ink` | alerta | Falta un paso ("Verificá tu email para sumar sellos.") |
| `error` | `paper` | `error`, `shadow-md` en `error` | alerta en `error` | Algo falló ("Email o contraseña incorrectos.") |

- Borde de 2px, radio `radius-md`, padding `space-3`, ícono de 20px a la izquierda, texto `body-sm` en `ink`: la primera frase en negrita y el resto en regular.
- Un banner que aparece después de una acción se anuncia: el error como `alert` y el resto como `status`. Uno que ya está al cargar la página no se anuncia.
- En código (`src/components/ui/banner.tsx`): `<Banner tone="error" title="La baja es irreversible.">No vas a poder recuperar tu cuenta.</Banner>`; `icon` cambia el ícono, `iconClassName` su color (el pin `text-success` de "Ubicación activada") y `announce={false}` le saca el rol.

### Flujos y resultados

Tres piezas de #208 que arman las pantallas de `docs/screens.md` › HU-07 (y, después, otras):

- **`FlowHeader`** (`src/components/navigation/flow-header.tsx`): el encabezado "✕ título" de los flujos. Barra `paper` a todo el ancho con borde inferior `ink` de 2px, "✕" en un área de 44px (`aria-label` "Cerrar") y el nombre del flujo en `label`, que no es el `h1`. Solo se ve en el celular (`md:hidden`).
- **`ResultScreen`** (`src/components/result-screen.tsx`): la pantalla de resultado, sin tarjeta. Tonos `error`, `notice`, `notice-soft` (`blue-soft`) y `pending` (el ícono gira solo si no se pidió menos movimiento). Círculo de 96px con borde de 3px y `shadow-md`, ícono de 44px, antetítulo de 13px, `h1` con el token `h1`, texto `body-sm` y las acciones pegadas al pie (`mt-auto`, con la zona segura). El foco va al `h1` al montarse; el rol (`alert` para el error, `status` para el resto) va solo sobre el texto y `announce={false}` lo saca.
- **`CameraViewport`** (`src/components/stamps/camera-viewport.tsx`): el visor de la cámara. `ink`, 300px de alto, `radius-lg`, borde de 3px y un marco de 180px (borde de 4px `cream` y anillo `ink`). Apagado (`frame={false}`) lleva el botón que enciende la cámara. Vive aparte del lector para no cargar zxing-wasm hasta abrir la cámara.

### Estado vacío

Cada lista tiene su vacío, que explica por qué no hay nada y cómo seguir. Va centrado y sin tarjeta, para no parecer un comercio más.

- Un círculo de 64px con borde punteado `ink` sobre `paper`, con un número ("0") o un ícono de 28px adentro. Es decorativo.
- Título en `h2` (o `h3` dentro de una sección), texto en `body-sm` `ink-muted` y, si hay, una acción: Primario ("Limpiar filtros", "Explorar comercios").
- En código (`src/components/ui/empty-state.tsx`): `<EmptyState icon="0" title="…" action={<Button>…</Button>}>texto</EmptyState>`; `titleAs` cambia el nivel del título.

### Esqueleto de carga

Cada lista y pantalla tiene estado de carga. El esqueleto reserva el lugar del contenido para que no salte al llegar.

- Bloque `sunken` con radio `radius-md`, sin borde ni sombra, del tamaño del contenido que va a reemplazar.
- Pulsa suavemente; con "reducir movimiento" queda quieto.
- Es decorativo (`aria-hidden`): el contenedor que carga anuncia el estado con `aria-busy` o un texto "Cargando…" para lectores de pantalla.

### Tarjeta

`Card` es la superficie base de toda tarjeta (la de comercio, la de la ficha, las del panel): cartón `paper` con borde `stroke`, radio `radius-md`, `shadow-md` y padding `space-4`.

- En código (`src/components/ui/card.tsx`): `Card` es la superficie y `CardHeader`, `CardTitle`, `CardDescription`, `CardContent` y `CardFooter` ordenan el contenido. Con `interactive` hace lo mismo que el botón (sube al pasar el mouse, se hunde al tocarlo); con `asChild` toda la tarjeta es el enlace: `<Card asChild interactive><Link href="…">…</Link></Card>`. Sin `interactive` es una tarjeta quieta, sin hover.

### Tarjeta de comercio

La tarjeta del listado muestra lo que el cliente necesita para decidir: quién es, qué tan lejos está, si está abierto, qué tan bien lo puntúan y cuántos sellos lleva ahí.

- Superficie `paper`, borde `stroke`, radio `radius-md`, `shadow-md`, padding `space-4`; toda la tarjeta es un enlace a la ficha y sube al pasar el mouse.
- Logo del comercio en círculo de 48px con borde de tinta; si no hay logo, sus iniciales en `display` sobre un tinte `orange-soft` o `blue-soft`, elegido a partir del id del comercio para que no cambie entre visitas. El artefacto también usa `lime`, pero acá no: `lime` queda solo para la recompensa.
- Nombre en `h3` (máximo dos líneas); debajo, tipo · distancia · horario en `body-sm` `ink-muted`.
- Abajo, separado por una línea `line-muted`: estrella `mustard` con el puntaje y la cantidad de reseñas, y el contador de sellos en `mono-sm`. Cuando el cliente puede canjear, el contador pasa a `lime` con "Recompensa lista".
- Sin reseñas suficientes (menos de 3), en lugar del puntaje dice "Nuevo".
- El consumidor provee: logo o iniciales, nombre, tipo, distancia ya formateada, horario, puntaje, cantidad de reseñas y sellos del cliente.

### Cartón de sellos

El cartón de sellos es la pieza más importante de Cartio: muestra de un vistazo cuántos sellos tiene el cliente en un comercio, cuántos le faltan y qué gana.

- Superficie `paper` con borde `stroke-thick`, radio `radius-lg` y `shadow-lg`: es la única tarjeta "más pesada" de la app.
- Grilla de 5 columnas con `space-3` de separación; para programas de 8 o 12 sellos, 4 o 6 columnas. Para recompensas de más de 12 sellos (hasta 50 por RN-26), se muestra una barra de progreso accesible con el contador `saldo/costo` para no saturar 375 px.
- Sello obtenido: círculo `lime` con un tilde de tinta y `shadow-sm`. Sello pendiente: `sunken` con borde punteado. El último lleva el ícono de regalo en `orange-soft` (y en `lime` con aro `ink` al completarlo, como en `docs/screens.md`).
- Arriba, el nombre del comercio con estilo `h3` (`<h2>` semántico dentro de `/mis-sellos`) y el contador en `price` (mono). Abajo, en `body-sm`, cuántos faltan, qué se gana y cuándo vencen los sellos.
- Al completarse, el botón primario "Canjear" aparece debajo del cartón.
- Al sumar un sello, el nuevo círculo pasa de punteado a `lime` con un rebote de 200 ms (sin movimiento si el usuario pidió reducirlo).
- Accesibilidad: `aria-label` con "Cartón de sellos: 7 de 10"; los círculos son decorativos.

### Marcador del mapa

Los marcadores de la vista mapa son las mismas piezas de cartón que el resto de la app: círculo con borde de tinta y el logo o iniciales del comercio adentro.

- Normal: círculo de 40 px, borde `stroke`, `shadow-sm`, logo sobre `paper` o iniciales sobre el tinte por comercio (`orange-soft` o `blue-soft`).
- Seleccionado: círculo `orange` de 52 px con `stroke-thick` (`p-1` cuando tiene logo para dejar visible el aro naranja) y `shadow-md`; abre una tarjeta flotante abajo del mapa con nombre, tipo, distancia, puntaje o "Nuevo", rango de precio (referencia por persona, sin signos), estado abierto/cerrado, botón "Ver ficha" (`Secundario`) y botón "Cómo llegar" (`Azul`).
- Grupo (al alejar el zoom): círculo `blue` de 44 px con la cantidad de comercios en `mono` negrita blanco.
- Ubicación del cliente: punto `blue` con aro `paper` y contorno de tinta.
- Implementación: `L.divIcon` de Leaflet con HTML propio y las mismas clases de Tailwind (sin `style` inline, respetando la CSP); los grupos con `react-leaflet-cluster` y su `iconCreateFunction`.
- El mapa base de OpenStreetMap va con su estilo por defecto: no se recolorea, para que la atribución y la legibilidad queden intactas.

### Navegación

Tres piezas que comparten la lógica de [`apps/web/src/lib/navigation/destinations.ts`](../apps/web/src/lib/navigation/destinations.ts), que decide qué destinos ve cada rol. `AppShell` monta `TopNav` en todas las rutas (en `/escanear` y `/mi-qr` solo desde `md`, porque en celular manda `FlowHeader`) y `AppFooter` en todas salvo `/caja`, `/escanear` y `/mi-qr`. `TopNav`, `SideNav` y `AppFooter` llevan `.no-print` para no ensuciar la exportación PDF de métricas. Qué destino va a qué rol, y por qué, está en [`screens.md`](screens.md) › Navegación por rol y tamaño de pantalla.

- **Barra inferior (celular, hasta `md`):** fija abajo, `paper` con borde superior `stroke`, 60 px de alto y hasta cuatro lugares de igual ancho (#258). Cada uno con ícono de lucide de 24 px arriba y la etiqueta en Inter 600 de 11 px; el último es la cuenta ("Perfil", o "Ingresar" sin sesión). El actual lleva fondo `blue-soft` y `aria-current="page"`. Suma `env(safe-area-inset-bottom)` para la PWA instalada (el layout declara `viewportFit: 'cover'`), y el contenido reserva su alto con `padding-bottom` (`--bottom-nav-offset`) para que no tape nada. En pantallas táctiles, mientras un campo que abre el teclado o el selector tiene el foco, la barra se corre fuera de la vista y ese alto pasa a 0. El aviso de verificación del email (RN-22) va debajo del encabezado en todas las pantallas con sesión, salvo Mi QR y Escanear, que ya lo explican en el centro de la pantalla. Su nombre accesible es "Principal, barra inferior".
- **Barra superior (celular y escritorio, `#400`, `#404`, `#408`):** fondo sólido `cream` con borde inferior `ink`, pegajosa (cambia de `shadow-sm` a `shadow-md` al scrollear) y con `.no-print`. A la izquierda (visible también en el celular) lleva el logo y la píldora táctil de zona aproximada en memoria (`AreaSelectorDialog`, `RNF-09`, con las 12 zonas de Corrientes, radio `1/2/5/10 km`, mapa Leaflet con círculo `.cartio-map-radius` y GPS aproximado). Desde `md` muestra los destinos centrados de `topNavigationFor`: anclas de portada con scroll-spy (`aria-current="location"`) para visitantes, enlaces `primary` en `text-sm` con subrayado `orange` de 3 px (`aria-current="page"`) para clientes, y bloques `operational` (`Panel`, `Modo caja`, gestión admin) con ícono y borde (`min-h-11`). A la derecha: para visitantes, únicamente `"Ingresar"` (Secundario; sin `"Probar demo"` ni `"Crear cuenta"`); con sesión, `AccountMenu` desplegable con la etiqueta de rol debajo del nombre, la lista unificada de `accountAccessItemsFor` (mismos nombres, orden e íconos que `/perfil`) y cierre de sesión. `"Sumá tu comercio"` vive en `MerchantCtaBand` y en el pie. Salto a una sola fila desde `xl:`.
- **Etiqueta de rol (#369, #404):** `Badge` `default` para "Cliente" y "Admin"; para "Dueño" y "Empleado" es un enlace con fondo `blue-soft`, sin subrayado y área de 44 px. Se muestra debajo del nombre en `AccountMenu` y en la tarjeta de `/perfil`.
- **Flujos a pantalla completa (`/mi-qr` y `/escanear`, #207):** hasta `md` no llevan el logo ni la barra inferior, y el contenido no reserva su alto; la pantalla pone su encabezado "✕ Título" (`FlowHeader`, de `flow-header.tsx`): `paper` con borde inferior `stroke`, el "✕" de 24 px sin caja en un área de 44 px (`aria-label` "Cerrar") y el título en `label`. Desde `md` llevan la barra superior de siempre y ese encabezado no se ve.
- **Selector del flujo "Sumar sello" (#220):** las dos pantallas llevan el título "Sumar sello" y, debajo, "Escanear \| Mi QR" (`AddStampMethodNav`), una barra segmentada de enlaces con `aria-current="page"`, en celular y escritorio. No se muestra al administrador (RN-27) ni mientras se confirma la visita. Al cambiar de método el foco pasa al `h1` de la pantalla nueva.
- **Panel lateral (dueño y administrador, `#404`, `#417`, `#419`, `#423`, `#427`):** columna `paper` fija debajo de `TopNav` (`sticky top-(--top-nav-height)`, `.no-print`, sin logo `cartio` duplicado) con borde derecho `stroke`, basada en `WorkspaceSidebar` y colapsable (`w-64/w-72` ↔ `w-18`, persistencia en `localStorage` con respaldo en memoria). En los cuatro espacios (`ficha`, `/perfil/*`, `/panel/[merchantId]/*` y `/admin/*`) el sidebar omite la cabecera repetida y alinea el toggle ghost (`border-transparent bg-transparent`, 44×44 px) en la misma fila que el primer título de sección (`Secciones`, `Mi cuenta`, `Gestión`, `Administración`). En el panel del dueño (`OwnerPanelShell`), `MerchantLogo` y el nombre se muestran en una franja compacta `"Comercio activo"` al inicio de `<main>` en todos los tamaños (desde `#431` no repite el estado `Abierto ahora`/`Cerrado` de `RN-41`, que queda en la tarjeta "Estado de la ficha"); al pie mantiene `"Abrir Modo caja"`, `"Ver ficha pública"` (`/comercios/[slug]`), `"Cambiar de comercio"` y `"Volver a mi perfil"` (`collapsedFooter` al contraer). En `Administración` mantiene `"Volver a mi perfil"` al pie (`collapsedFooter` al contraer). Destinos con ícono de 20 px; el actual en `orange-soft` con borde `ink` y `shadow-sm`.
- **Barra inferior del panel del dueño (celular, hasta `md`):** Menú · Sellos · Caja · Más, con la misma forma que la del cliente y sin la cuenta. "Más" abre una hoja con el resto de los destinos (Empleados incluido), con sus íconos, "Ver ficha pública" (cuando existe `slug`), "Cambiar de comercio" y "Volver a mi perfil" (#90, #419). El contenido y el pie reservan su alto (`--bottom-nav-offset`).
- **Destinos sin pantalla:** cada uno tiene un `ready` y no se muestra hasta que su ticket lo pasa a `true`. `clientDestinations` rige únicamente la barra inferior (`BottomNav`), mientras `TopNav` usa `topNavigationFor` (`#400`). Hoy está Comercios; para el cliente con sesión, también Mis sellos (ambas barras) y Mi QR (solo en la superior). Inicio espera su pantalla. En el celular, sumar un sello se abre con el botón "Sumar sello" de "Mis sellos" (#220): la barra inferior no lleva Escanear ni Mi QR.
- **Un rol solo ve lo suyo (RN-27):** el administrador no ve destinos de cliente. Mientras se recupera la sesión, o si falta el rol de `GET /me`, solo se muestran los destinos que ven todos los roles posibles, así ninguno aparece y desaparece. La que autoriza es la API (`docs/roles.md`); la barra solo ordena lo que se ofrece.
- **Accesibilidad:** `nav` con nombre, `aria-current="page"`, áreas táctiles de 44 px o más, íconos decorativos (`aria-hidden`) con la etiqueta visible al lado, y un esqueleto de la cuenta con texto para lectores de pantalla mientras carga.

### Pie de la app

Provisorio hasta que esté en el artefacto (#187, renovado en #296). `AppShell` monta `AppFooter` (`app-footer.tsx`) debajo del contenido; las columnas y sus enlaces salen de `footerSectionsFor` / `footerLinksFor` en [`footer-links.ts`](../apps/web/src/lib/navigation/footer-links.ts), así que sumar uno es agregar una entrada.

- **Dónde va (`#404`):** en todas las pantallas de la app (incluidos `/panel`, `/admin` e ingreso/registro/demo/sumar comercio), salvo el Modo caja (`/caja`) y los flujos a pantalla completa (`/mi-qr` y `/escanear`) en ningún tamaño. Lleva `.no-print` para no imprimirse en informes PDF.
- **Con la barra inferior:** queda arriba de ella, dentro del alto que reserva el contenido. En las pantallas cortas queda al pie de la ventana.
- **Aspecto (`#408`, `#412`):** banda oscura `ink` a sangre debajo de `TicketDivider` con texto `cream` / `cream/80`, acentos y estado activo en `lime` (excepción de alto contraste sobre `ink`) y ancho `max-w-6xl`. Grilla de una columna en celular, dos en `sm` y tres en `lg` (`lg:grid-cols-3 lg:gap-12`) sin ícono lateral: `Sobre nosotros`, `Descubrí` y `Contacto`. Sin franja superior promocional `"¿Ya sabés qué comer hoy?"`. Debajo, línea divisoria horizontal (`border-t border-cream/25`), barra inferior con copyright a la izquierda y los 3 enlaces legales horizontales a la derecha, y como cierre el wordmark decorativo `Cartio` (`aria-hidden="true"`, excepción a la regla en minúscula del logotipo de la barra) centrado en grande en `font-display font-extrabold text-orange` con escala fluida `clamp(3.5rem, 2rem + 8vw, 8.5rem)` y `tracking-[-0.04em]` (`#ff6125` sobre `#111111`, contraste 6,28:1).
- **Contenido:** `Sobre nosotros` (`Quiénes somos`, `Preguntas frecuentes`, `Cómo funciona` para visitantes, `Sumá tu comercio` para visitantes y clientes), `Descubrí` (`Comercios`, `Platos`, `Asistente de IA` para visitantes y clientes, `Ingresar`, `Crear cuenta` y `Probar demo` —con `NEXT_PUBLIC_DEMO_MODE=true`— para visitantes) y `Contacto` (correo de contacto y bloque informativo `"O instalala como app web"` con distintivo honesto de PWA instalable). La barra inferior reúne `Términos y privacidad`, `Tus derechos (Ley 25.326)` y `Datos y privacidad`. Todo filtrado por audiencia (`RN-27`).
- **Accesibilidad:** `<footer>` (`contentinfo`), uno solo por pantalla; listas con `role="list"`, enlaces de `min-h-11`, foco visible en `lime` y `aria-current="page"` en el de la pantalla actual.

## Implementación con Tailwind CSS 4 y shadcn/ui

Los tokens se declaran una vez en el CSS global con `@theme` (Tailwind genera las clases `bg-orange`, `text-ink`, `shadow-md`, `rounded-md`, etc.) y se mapean a las variables que usan los componentes de shadcn/ui:

```css
@import "tailwindcss";

/* Las variables las define next/font en <html> (app/layout.tsx). */
@theme inline {
  --font-display: var(--font-bricolage), "Arial Black", sans-serif;
  --font-sans: var(--font-inter), system-ui, sans-serif;
  --font-mono: var(--font-space-mono), ui-monospace, monospace;
}

@theme {
  --color-cream: #fff6e9;
  --color-paper: #ffffff;
  --color-sunken: #f6eddc;
  --color-ink: #111111;
  --color-ink-muted: #5c5650;
  --color-line-muted: #e6dccb;
  --color-orange: #ff6125;
  --color-orange-soft: #ffe1d3;
  --color-blue: #375ac7;
  --color-blue-soft: #dfe5fb;
  --color-mustard: #d7b324;
  --color-lime: #cdf546;
  --color-success: #1a7f37;
  --color-error: #b42318;

  --text-display: 2.5rem;
  --text-display--line-height: 1;
  --text-h1: 2rem;
  --text-h1--line-height: 1.05;

  --radius-sm: 6px;
  --radius-md: 12px;
  --radius-lg: 20px;

  --shadow-sm: 2px 2px 0 0 #111111;
  --shadow-md: 4px 4px 0 0 #111111;
  --shadow-lg: 6px 6px 0 0 #111111;
}

/* Variables que leen los componentes de shadcn/ui */
:root {
  --background: var(--color-cream);
  --foreground: var(--color-ink);
  --card: var(--color-paper);
  --card-foreground: var(--color-ink);
  --popover: var(--color-paper);
  --popover-foreground: var(--color-ink);
  --primary: var(--color-orange);
  --primary-foreground: var(--color-ink);
  --secondary: var(--color-blue);
  --secondary-foreground: #ffffff;
  --muted: var(--color-sunken);
  --muted-foreground: var(--color-ink-muted);
  --accent: var(--color-orange-soft);
  --accent-foreground: var(--color-ink);
  --destructive: var(--color-error);
  --border: var(--color-ink);
  --input: var(--color-ink);
  --ring: var(--color-blue);
  --radius: 12px;
}
```

Al agregar cada componente de shadcn/ui (a mano o con la CLI), se ajusta su variante por defecto a la mecánica de arriba: `border-2 border-tinta shadow-md` en reposo, `hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-lg` y `active:translate-x-0.5 active:translate-y-0.5 active:shadow-sm`. La sección Componentes describe cómo queda cada uno.

## Pendiente

- **Tema oscuro:** no está definido todavía; se define primero en el artefacto y va en su propio ticket. Para que sea redefinir los tokens y no tocar cada componente, los componentes usan solo las clases de los tokens (`bg-paper`, `text-ink`, `border-ink`), nunca hexadecimales ni `white` o `black` sueltos. Las sombras de `@theme` llevan `#111111` escrito: el tema oscuro las tiene que pasar a `var(--color-ink)` o a un token propio.
- Componentes que faltan: formulario de reseña en 3 pasos. El asistente (#102, panel flotante en #269: ver [Asistente flotante](#asistente-flotante)) vive en `apps/web/src/components/assistant/` y reutiliza botones, tarjetas, banners y el estado vacío. Cómo se ven en el artefacto: [`screens.md`](screens.md) › Esqueletos y patrones comunes. Ya están en `apps/web/src/components/ui/`: botón, badge, tarjeta, esqueleto, etiqueta, input, campo y diálogo (#70), chip, hoja inferior, barra segmentada, banner de estado y estado vacío (#198); en `apps/web/src/components/stamps/`: cartón de sellos (#81); y en `apps/web/src/components/merchants/`: mapa, tarjeta flotante y esqueleto del mapa (#97), y selector de ubicación (#98). Fuera de `ui/`, de #208: `FlowHeader` (`components/navigation/`), `ResultScreen` (`components/`) y `CameraViewport` (`components/stamps/`); ver [Flujos y resultados](#flujos-y-resultados).
- **`--secondary` no coincide con la tabla de Botón:** en el bloque de Implementación `--secondary` es `blue`, pero el botón Secundario es `paper` y el que va en `blue` es la variante Azul. En #70 el botón no usa `--secondary`; se resuelve cuando se agregue un componente de shadcn que sí lo lea.

## Evolución editorial (Fases 1 a 3 del rediseño UI/UX)

Sobre la misma paleta y tipografías de Cartio, la portada (`/`), la ficha pública (`/comercios/[slug]`), los flujos de cuenta/cliente y las superficies de operación suman una composición de mayor contraste y ritmo por bandas a sangre (`orange`, `ink`, `cream`, `sunken`):

- **Primitivos de banda y encabezado:** `SectionBand` (`src/components/ui/section-band.tsx`) y `PageHeader` (`src/components/ui/page-header.tsx`).
- **Motion con `gsap` + `ScrollTrigger` (`src/components/motion/`):** `ScrollReveal`, `ParallaxFrame`, `KineticMarquee` (con botón visible `"Pausar"` / `"Reanudar"` sin `aria-pressed`, WCAG 2.2.2) y `TicketDivider` (`checker`, `checker-orange`, `ticket`). Todo el movimiento corre solo bajo `prefers-reduced-motion: no-preference`, animando únicamente `transform` y `opacity`, con estado final siempre visible. `gsap` se baja recién cuando la persona se desplaza y una sección animada está por verse (`onScrollNear`, #448).
- **Assets editoriales propios:** `apps/web/public/images/editorial/` (`hero-feast`, `stamp-craft`, `merchant-kitchen`), en WebP de menos de 150 kB y en dos tamaños (640 px y el original); se muestran con `editorialImage` y `srcSet` (#448). Fueron generadas con estos prompts (los JPG originales, con su marca de origen, quedan en el historial de Git):
  - `hero-feast`: "Editorial food photography 4:3 overhead 3/4 angle on warm cream (#fff6e9) surface with terracotta orange (#ff6125) linen accents: golden Argentine empanadas, sliced grilled steak, artisanal smash burger with melted cheese, iced specialty coffee, and artisanal ice cream bowl. Crisp studio lighting, clean shadows, vibrant appetizing colors, zero text, zero logos."
  - `stamp-craft`: "Tactile risograph print illustration 1:1 no text or letters: vintage wooden rubber stamp at 3/4 angle stamping a minimalist cup and star emblem in lime green (#cdf546) and deep black (#111111) ink onto cream cardstock (#fff6e9), bold black ink outlines, clean neobrutalist editorial graphic, zero text."
  - `merchant-kitchen`: "Warm high-contrast editorial photography 16:9 of a contemporary neighborhood cafe and bistro counter in Argentina: freshly pulled espresso in ceramic cup, golden medialunas on metal tray, plated brunch dishes ready on warm wood counter, natural side lighting, zero people facing camera, zero legible text or logos."
- **Portada (`/`):** `HomeHeroStage` dual `orange` (con SVG de línea de cocina animados suavemente en `hero-kitchen-backdrop.tsx`, sin buscador duplicado ni `"Cómo funciona"`, y CTAs con anillo de foco `ink` para contraste sobre `orange`: `"Explorar platos"` con `ArrowRight`, `"Probar demo"` con `Play` —o `"Ver mapa"` con `Map`— y `"Preguntar a la IA"` con `Sparkles` abriendo el panel flotante o redirigiendo a `/asistente`) + `ink` (con `CategoryLeadersShowcase`: el mejor comercio abierto de cada categoría de la BD con portada real o banner tipográfico de iniciales y badge `Nuevo` según RN-14), cinta horizontal de categorías de la BD, `HomeHighlightsSection` («Explorá tu zona»: buscador, 10 comercios y 10 platos destacados con sus botones a `/comercios` y `/platos`, RN-47), riel editorial continuo de sellos y canjes con el simulador de cartón (`StampBand`), roles resumidos (`RolesComparisonSection`, sin botones finales ni badges laterales) y banda a sangre `MerchantCtaBand` (sin tarjeta ni badge de esquina). Con sesión iniciada, `AuthenticatedWelcomeStrip` omite la botonera duplicada porque los accesos del rol viven en `TopNav`.
- **Catálogos (`/comercios` y `/platos`, `#446`):** contenedor `max-w-6xl`, selector segmentado "Comercios | Platos" (dos enlaces, con `aria-current` en la página actual) y debajo el `h1`, los filtros y la grilla. La portada solo muestra los destacados (RN-47), sin filtros, y cada lista tiene su botón al catálogo.
- **Barra superior (`TopNav`, `#400`, `#404`, `#408`):** global en todas las rutas (salvo `< md` en `/escanear` y `/mi-qr`, y en `/caja` durante `deliveryPending`, `RN-07`), con `.no-print` y alto sincronizado en `--top-nav-height`. Fondo sólido `bg-cream` pegajoso con logo + píldora de zona aproximada (`AreaSelectorDialog` con las 12 zonas de Corrientes, selector de radio `1/2/5/10 km`, mapa Leaflet con círculo `.cartio-map-radius` y GPS aproximado en memoria, `RNF-09`), accesos con scroll-spy para visitantes (`/#explorar`, `/#mejor-puntuados`, `/#como-funciona`, `/#roles`) o por rol para usuarios con sesión (`RN-27`), únicamente `"Ingresar"` para visitantes (`#408`) y `AccountMenu` desplegable con `RoleBadge` sin subrayado debajo del nombre, lista unificada con `/perfil` (`accountAccessItemsFor`) y cierre de sesión.
- **Ingreso, registro, alta de comercio, recuperación y demo (`/ingresar`, `/registrarse`, `/sumar-comercio`, `/recuperar-contrasena`, `/demo`, `#412`, `#417`, `#423`):** `AuthShell` admite `liveShowcase` en el panel izquierdo con el mismo `CategoryLeadersShowcase`, sin `TicketDivider` propio para unirse limpio al damero superior de `AppFooter`. `/ingresar` y `/registrarse` (en la vista del formulario) mantienen un `<h1>` `sr-only` y omiten `AuthFooter` (con botón `"Probar demo"` e ícono `Play` en `/ingresar`). `/sumar-comercio` muestra solo el `<h1>` `"Sumá tu comercio a Cartio"` arriba del formulario y `AuthFooter showMenuLink={false}` debajo. `/recuperar-contrasena` usa `liveShowcase` y omite los enlaces redundantes `"Volver a ingresar"` (`#423`). `/demo` usa `liveShowcase`, tarjetas horizontales apiladas, sin `AuthFooter`, sin mencionar `"del seed"` y con enlace `"ingresá acá"`.
- **Pie común (`AppFooter`, `#408`, `#412`):** banda oscura `ink` a sangre debajo de `TicketDivider` con 3 columnas de ancho completo sin numeración (`Sobre nosotros`, `Descubrí`, `Contacto` con bloque informativo de PWA instalable), línea divisoria horizontal, barra inferior con copyright y enlaces legales horizontales, y wordmark `Cartio` centrado en grande en `text-orange` al final.
- **Página institucional (`/quienes-somos`):** misión del proyecto, pilares y preguntas frecuentes (sin términos `_Evitar_` del glosario).
- **Sidebar modular colapsable (`WorkspaceSidebar`, `#417`, `#419`, `#427`):** primitivo compartido delimitado entre `TopNav` y `AppFooter` (`sticky top-(--top-nav-height) h-[calc(100dvh-var(--top-nav-height))]`, `.no-print`, scroll interno independiente, soporte `mobileFlow="stacked"` para un solo `<aside>` responsive) con botón ghost `PanelLeftClose` / `PanelLeftOpen` (`border-transparent bg-transparent text-ink-muted hover:bg-sunken hover:text-ink`, 44×44 px, `aria-expanded`, persistencia en `localStorage` con respaldo en memoria) integrado en la fila del primer título de sección cuando no hay `header`, que contrae `w-64`/`w-72` a `w-18` mostrando solo íconos con `title` y nombre accesible `sr-only`. Lo usan `SideNav` (`AdminShell` y `OwnerPanelShell`), `ProfileWorkspaceShell` (`/perfil/*`) y `MerchantProfileScreen` (`/comercios/[slug]`).
- **Fases 2 y 3:** resumen `<dl>` y sombra celebratoria `lime` en `/mis-sellos`, anillo radial SVG en `/mi-qr`, ticket troquelado en `/canjes/[redemptionId]`, `/caja` con tarjetas en 2 columnas (`MerchantLogo`, rol, badge `Activo` `RN-24` y `"Abrir caja"`) y `/caja/[merchantId]` con cabecera operativa `paper` y 3 tarjetas táctiles (`bg-orange` para `"Cobrar con sello"`, barra compacta `ink`/`orange` solo durante `deliveryPending`, `RN-07`, `#423`), `/perfil` con franja de resumen y grilla 2 columnas (`Foto` + `Tus datos`), `/admin` con KPIs reales de `counts`, `Badge` en tablas y tarjetas de denuncia alineadas, `/comercios/[slug]` con sidebar modular sin cabecera duplicada + `MerchantLogo` junto al `<h1>` + menú filtrable sin barra sticky + resumen de reseñas, y `/panel` con pulso operativo de 30 días y tarjetas enriquecidas (`#419`, `#423`).
