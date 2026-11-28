# Antipatrones, estados y Definition of Done

## Estados que todo componente interactivo cubre
Reposo · hover (solo mouse) · presionado · focus-visible · deshabilitado · cargando (`aria-busy`) · error (`aria-invalid`, `user-invalid:`) · abierto/cerrado · seleccionado (`aria-pressed`, `aria-current`) · contenido largo (nombre de comercio de dos líneas, precio grande) · `prefers-reduced-motion`.

## Antipatrones
- **Clases y tokens:** clases interpoladas · hex, sombras difusas, degradados o transparencias en componentes · valores arbitrarios repetidos sin token · tokens inventados que no están en docs/design.md · clases `dark:` sin tema oscuro definido.
- **Color:** texto blanco sobre `naranja` · texto `naranja` sobre `crema` · texto `tinta` sobre `azul` · `lima` fuera de sellos y recompensas · dos botones `naranja` a la vista · color como única señal.
- **CSS:** CSS propio sin `@layer` que pisa utilities · `@apply` para recrear `.btn` o `.card` · `space-*` con hijos condicionales · `transition-all` · `z-[9999]`.
- **Componentes:** CVA para un booleano · ternarios gigantes en JSX · `className` reemplazando variantes · margen externo en componentes reutilizables · lógica de feature en `components/ui` · editar primitivas sin comentar el cambio · actualizar shadcn sin diff · `<button>` que navega · `div` con `onClick`.
- **Accesibilidad:** foco solo con `ring` · `outline-none` sin reemplazo · targets de menos de 44 px · inputs de menos de 16 px · animaciones sin `motion-reduce` · toasts como único aviso de un error · JS para hover o estados que resuelven `group`/`peer`/`has`/`aria`.

## Definition of Done
**Tokens y theme**
- Solo tokens de docs/design.md. Cualquier token nuevo, agregado primero ahí.
- Pares texto/fondo según la tabla de contraste del documento.

**Componentes**
- Mecánica de cartón aplicada: borde, sombra dura, hover que sube, presionado que baja, 120 ms, `motion-reduce`.
- Variantes semánticas tipadas; primitivas sin lógica de feature ni margen externo; cambios a shadcn comentados.
- Estados de la lista de arriba implementados.

**Responsive y accesibilidad**
- Probado a 375 px y en escritorio (480 px de contenido o grilla de 12 columnas en el panel).
- Container queries en componentes reutilizables.
- Foco `azul` visible también en forced colors; targets de 44 px (48 en la caja); inputs a 16 px.
- Probado con teclado, con zoom al 200 % y con un nombre de comercio largo.

**Calidad**
- `npm run lint` y `npm run typecheck` en verde.
