# Plan: 8.10 · Footer de la app (#187)

Fecha: 2026-12-13 · Issue: #187 (spec #21) · Rama: `feat/187-footer` (desde `develop`, `8fd1a2a`) · PR hacia `develop` con `Closes #187` · Estado: aprobado el 2026-12-13 con las decisiones como están; fases 0 y 1 hechas; en la fase 2 falta el PR

## Contexto

Hoy el único pie de la app es el `<footer>` suelto de `app/page.tsx`, con un solo enlace a "Términos y privacidad". En el resto de las pantallas no hay forma de llegar a los términos sin pasar por el registro, y el contacto para los pedidos de datos (Ley 25.326, `src/lib/contact.ts`) solo aparece dentro de los términos y de la baja.

**No hay diseño en el artefacto.** `docs/screens.md` › Diferencias, fila 15, lo dice: "No hay footer: la barra inferior ocupa el pie", y deja para este ticket decidir cómo convive con la barra inferior. Tampoco hay un componente "Footer" en `docs/design.md`. Lo que sí está escrito y manda:

- El issue: contenido mínimo, enlaces en `blue`, borde de tinta arriba, sin colores nuevos, arriba de la barra inferior, landmark `contentinfo`, enlaces de 44 px, axe, y sin footer en las pantallas a pantalla completa.
- `docs/design.md`: Principios (la tinta manda, `blue` es navegación, 44 px), Color (enlaces en `blue` sobre `cream`, 5,7:1), Logo ("cartio" en minúscula, ícono y logotipo como un solo enlace "Cartio, inicio"), Espaciado (márgenes `space-4`) y Navegación (barra inferior, flujos a pantalla completa).
- #186 (cerrado) ya montó el layout común: `AppShell` en `app/layout.tsx` (`src/components/navigation/app-shell.tsx`). Es "el layout común" del primer criterio, así que no aplica el camino de `app/layout.tsx` que el issue deja para el caso en que #186 no hubiera entrado.

## Criterios de aceptación (#187)

- [ ] Hay un componente de footer en el layout común (`AppShell`) y se borra el footer suelto de `app/page.tsx`.
- [ ] Muestra como mínimo: el logotipo o el ícono de Cartio; "Términos y privacidad" (`routes.terms`); el contacto de `src/lib/contact.ts`; una línea que aclare que es un proyecto del bootcamp.
- [ ] Usa los tokens y componentes de `docs/design.md`: enlaces en `blue`, borde de tinta arriba y sin colores nuevos.
- [ ] Dado un celular con la barra inferior, cuando llego al final de la página, el footer queda arriba de la barra y no debajo.
- [ ] Es un `<footer>` (landmark `contentinfo`) con enlaces de al menos 44 px de alto, y pasa axe.
- [ ] Las pantallas a pantalla completa (Modo caja, Mi QR) no lo muestran.

Reglas de negocio: ninguna.

## Decisiones (aprobadas el 2026-12-13)

1. **Va dentro de `AppShell`, no en `app/layout.tsx`.** `AppShell` ya sabe qué ruta es de navegación, cuál es un flujo y cuánto alto reserva la barra inferior. Ponerlo ahí resuelve tres criterios con la lógica que existe, sin duplicar listas de rutas.
2. **Dónde se muestra:** en todas las pantallas que llevan navegación. No se muestra en:
   - **el ingreso y los pasos de la cuenta** (`routesWithoutNavigation`): son pantallas de corrido, sin barras, con su propio pie (`AuthFooter`, "Ver el menú sin cuenta") y con el enlace a los términos en el registro. Así, el footer va con la navegación: donde no hay barras, tampoco hay footer;
   - **los flujos a pantalla completa** (`flowRoutes`: `/mi-qr` y `/escanear`), **en todos los tamaños**. En escritorio esas pantallas sí llevan la barra superior, pero siguen siendo un trámite de un solo paso; mostrar el footer solo desde `md` agrega un caso más sin ganar nada. El Modo caja (`/caja`, #85) entró con `develop` durante el ticket: está en `routesWithoutNavigation`, no en `flowRoutes`, así que queda sin footer. Se anota en `docs/design.md`.
3. **Arriba de la barra inferior, sin trucos de posición.** El footer va dentro del contenedor que ya reserva el alto de la barra (`bottomNavOffsetClass`), después de `children`. Así el `padding-bottom` queda debajo del footer, y el footer nunca queda tapado. El contenido pasa a un `div` con `flex-1` para que, en las pantallas cortas, el footer quede al pie de la ventana y no a la mitad.
4. **Aspecto (diseño provisorio, dentro de `design.md`):**
   - Fondo `paper` con borde superior `stroke` (`border-t-2 border-ink`), como la barra superior pero al revés. Sin sombra: es una banda, no una pieza que se levanta. Sin colores nuevos.
   - Contenido en el mismo ancho que el resto (`max-w-5xl`, `px-4`), `py-6`.
   - En el celular, una columna: logo, enlaces y la aclaración. Desde `md`, dos zonas: el logo a la izquierda y los enlaces a la derecha, con la aclaración debajo, a todo el ancho.
   - **Logo:** se reusa `BrandLink` (ícono y "cartio", enlace a `/`, nombre "Cartio, inicio"). Repite el enlace de la barra superior, que es lo común en un pie y no rompe axe. En el pie va más chico, con la prop `size="sm"` (ícono de 32 px), en lugar de pisar sus clases desde afuera.
   - **Enlaces:** "Términos y privacidad" (`routes.terms`) y el email de contacto como `mailto:`, los dos en `label` (`text-sm font-semibold`), `text-blue underline underline-offset-4`, con `inline-flex min-h-11 items-center` para llegar a los 44 px. El email lleva delante "Contacto:" en `ink-muted` (fuera del enlace) y `break-all`, como en los términos.
   - **Aclaración del bootcamp:** `caption` en `ink-muted` (6,8:1 sobre `cream`; sobre `paper` es mayor). Texto (decidido con el usuario el 2026-12-13): "Cartio es un proyecto final del Bootcamp 5.0 by Devlights, sin fines comerciales." Texto plano, sin enlace.
5. **En la propia página de términos** el enlace lleva `aria-current="page"`, como la navegación, para que el lector de pantalla diga que ya está ahí. No se oculta: el footer tiene que ser el mismo en todas las pantallas.
6. **El email provisorio se usa igual.** `privacyContactEmail` sigue siendo `correo-temporal@example.com`; el footer lo lee de `src/lib/contact.ts`, así que cuando se cambie ahí cambia en todos lados. El TODO de ese archivo ya avisa que hay que cambiarlo antes de publicar; se suma el footer a la lista de lugares que lo muestran.
7. **Qué enlaces van, separado de cómo se ven (como la navegación).** Igual que `destinations.ts` para las barras, los enlaces del footer viven en una configuración pura, `src/lib/navigation/footer-links.ts`: cada uno con `id`, etiqueta, `href` y si es un `mailto:`. `footerLinksFor(pathname)` los devuelve con `current` calculado (decisión 5). El componente solo los dibuja. Sumar un enlace (por ejemplo "Acerca de", cuando exista) es agregar una entrada, sin tocar el componente. No lleva roles ni `ready`: hoy todos ven los mismos enlaces y todos tienen pantalla; si un ticket necesita esconder uno, se agrega ahí.
8. **Componente sin estado.** `AppFooter` no usa estado ni efectos; recibe `pathname` del `AppShell` (que ya lo lee) y se lo pasa a `footerLinksFor`. Va en `src/components/navigation/app-footer.tsx`, junto a las barras, porque es parte del marco común.

## Diseño

### Archivos nuevos

| Archivo | Qué hace |
| --- | --- |
| `src/lib/navigation/footer-links.ts` (+ test) | Enlaces del footer y `footerLinksFor(pathname)` (decisión 7). Test sin renderizar: los dos enlaces con sus `href` y `current` solo en `/terminos-y-privacidad`. |
| `src/components/navigation/app-footer.tsx` | `AppFooter({ pathname })`: `<footer>` con `BrandLink`, los enlaces de `footerLinksFor` y la aclaración. |
| `src/components/navigation/app-footer.test.tsx` | Contenido mínimo, `href` de cada enlace (`routes.terms`, `mailto:${privacyContactEmail}`), `aria-current` en los términos, clase `min-h-11` en los enlaces y axe. |

### Archivos que se tocan

- `src/components/navigation/app-shell.tsx`: monta `AppFooter` después de `children`, dentro del contenedor con `bottomNavOffsetClass`, salvo en los flujos. El contenido queda en un `div` con `flex flex-1 flex-col`.
- `src/components/navigation/app-shell.test.tsx`: tests nuevos (abajo).
- `src/components/navigation/brand-link.tsx`: suma la prop `size` (`md` o `sm`).
- `apps/web/README.md`: menciona el pie en `components/navigation/`.
- `app/page.tsx`: se borra el `<footer>` y el `import` de `Link` y de `routes` si quedan sin uso.
- `app/page.test.tsx`: el test "el pie enlaza a los términos y la privacidad" se borra; la página ya no tiene pie propio y lo cubre el test del `AppShell` (con permiso, por ser borrar un test).
- `src/lib/contact.ts`: el comentario suma que el footer también muestra el email.
- `docs/design.md`: Componentes › Navegación (o una sección "Pie de la app" a continuación) con el footer: dónde va, dónde no, medidas, colores y accesibilidad. Se aclara que es provisorio hasta que esté en el artefacto.
- `docs/screens.md` › Diferencias, fila 15: "Resuelta en #187" con la decisión de convivencia con la barra inferior y "hay que pasarlo al artefacto".
- `CHANGELOG.md` en `[Sin publicar]`.

### Tests

En `app-footer.test.tsx`:

- `muestra el logo, los términos, el contacto y la aclaración del bootcamp`.
- `los enlaces llevan a los términos y al email de contacto` (`href` exactos).
- `en los términos el enlace marca la página actual` (`aria-current="page"` solo ahí).
- `los enlaces miden al menos 44 px` (clase `min-h-11`; jsdom no mide, como en los demás tests de navegación).
- `no tiene violaciones de axe` (`expectNoAxeViolations`).

En `app-shell.test.tsx`:

- `muestra el footer en las pantallas con navegación` (listado, ficha, perfil, términos).
- `no muestra el footer en el ingreso ni en los pasos de la cuenta`.
- `no muestra el footer en los flujos a pantalla completa` (`/mi-qr`, `/escanear`).
- `el footer queda dentro del espacio reservado para la barra inferior`: el `contentinfo` está dentro del contenedor con `bottomNavOffsetClass` y antes de la barra inferior en el DOM.
- Que haya un solo `contentinfo` por pantalla (que no conviva con el pie viejo).

## Fases

Cada fase termina con `npm test`, `npm run lint` y `npm run typecheck` en verde, una revisión en el navegador (celular de 375 px y escritorio) y **se detiene para revisión**. Un commit por fase, con permiso.

### Fase 0 — Rama · Estado: hecha

- Rama `feat/187-footer` desde `develop` (`8fd1a2a`), sin upstream hasta el primer push. Este plan va en su propio commit.

### Fase 1 — Componente y montaje · Estado: hecha

- En el navegador se revisó el footer en celular y escritorio. Quedaron sin probar a mano el recorrido con teclado, y Mi QR y Escanear (piden sesión; los cubren los tests).

- `footer-links.ts`, `app-footer.tsx` y sus tests.
- `AppShell` lo monta según la decisión 2; tests del `AppShell`.
- `app/page.tsx` sin su footer; se ajusta `app/page.test.tsx`.
- Comentario de `src/lib/contact.ts`.
- Revisión en el navegador:
  - celular: listado hasta el final (el footer arriba de la barra inferior, nada tapado), una pantalla corta (404 o favoritos vacío: el footer al pie de la ventana), Mi QR y Escanear sin footer, ingreso sin footer;
  - escritorio: las dos zonas del footer, términos con el enlace marcado;
  - teclado: el footer es lo último antes de la barra inferior en el orden de tabulación y el foco se ve.

### Fase 2 — Documentación, `/evaluate` y PR · Estado: falta el PR

- Al traer `develop` entró el Modo caja (#227): `/caja` está en `routesWithoutNavigation`, así que no lleva footer (lo prueba `app-shell.test.tsx`).

- `docs/design.md`, `docs/screens.md` (fila 15) y `CHANGELOG.md`.
- `/evaluate`, y PR a `develop` con `Closes #187`, con capturas del footer en celular y escritorio.

## Riesgos a vigilar

- **Dos `contentinfo`:** si alguna pantalla tiene su propio `<footer>` fuera de un `main`, `article` o `section`, axe marca `landmark-contentinfo-is-top-level` o `landmark-no-duplicate-contentinfo`. Hoy el único es el de `app/page.tsx`, que se borra. `AuthFooter` está en pantallas sin `AppShell`, así que no convive con el nuevo.
- **Pantallas que usan `flex-1` para centrar:** la 404, `error.tsx`, los resultados de Escanear. Con el footer después, siguen ocupando el resto de la columna; se verifica que la 404 no quede corrida.
- **El orden de tabulación:** el footer va antes de la barra inferior en el DOM, así que con Tab se llega al footer y después a la barra. Es el orden visual en el celular.
- **El email provisorio a la vista en todas las pantallas:** hasta que el equipo ponga el real, cualquiera que vea la demo lo ve. Es lo que pide el issue; queda dicho en el PR.

## Fuera de alcance

- El diseño definitivo del footer en el artefacto: cuando esté, se actualiza el issue y se ajusta.
- Cambiar el email de `src/lib/contact.ts` por el real.
- Separar "Términos" y "Privacidad" en dos páginas.
- El panel del dueño: el ticket que lo monte decide si su ruta lleva footer (decisión 2). El Modo caja (#85) ya entró sin footer.
