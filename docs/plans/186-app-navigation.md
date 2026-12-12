# Plan: 8.7 · Navegación de la app e ícono de Cartio (#186)

Fecha: 2026-12-11 · Issue: #186 (spec #21) · Rama: `feat/186-navegacion-de-la-app` (desde `develop`) · PR hacia `develop` con `Closes #186` · Estado: plan aprobado; fases 1, 2, 3 y 5 hechas y commiteadas; `/evaluate` corrido y sus hallazgos corregidos; la fase 4 espera a #198

## Contexto

Hoy no hay navegación común. `UserNav` (`components/auth/user-nav.tsx`) es el acceso provisorio del inicio: saludo con avatar que lleva al perfil, "Favoritos", "Cerrar sesión" y el aviso de verificación del email. Cada pantalla de segundo nivel tiene su propio "Volver". El diseño está decidido en el artefacto (`00-indice` › Navegación) y descrito en `docs/screens.md` › Navegación por rol y tamaño de pantalla.

### Trabajo en paralelo

- **#198 (`feat/198-pantallas-segun-el-artefacto`, sin mergear)** toca casi todas las pantallas que #186 tiene que tocar al final: `user-nav.tsx`, `app/page.tsx`, `app/layout.tsx` (solo `themeColor`), el perfil (que pasa a tener "Cerrar sesión" y la lista de accesos), favoritos, la ficha y la baja. Además creó `components/navigation/screen-header.tsx` (`ScreenHeader` y `BackLink`), el "← Título" provisorio pensado para que #186 lo tome.
- **#185 (`fix/185-estilos-overlay-y-errores`)** toca la CSP y agrega `app/error.tsx` y `app/global-error.tsx`. No comparte archivos con #186 salvo, quizás, `CHANGELOG.md`. `error.tsx` se renderiza dentro del layout raíz, así que va a quedar con la navegación alrededor: es lo esperado. `global-error.tsx` tiene su propio `<html>` y queda sin navegación.

**Estrategia (decidida):** la rama sale de `develop`. Las fases 1 a 3 crean archivos nuevos y tocan solo `app/layout.tsx` y los íconos, así no pisan a #198. La fase 4, que saca `UserNav` y los "Volver" que sobran, se hace **después de que #198 entre en `develop`**, con un rebase. Hasta entonces el inicio muestra la barra nueva y `UserNav` a la vez; el PR no se abre antes de la fase 4. Si se sacara `UserNav` antes, en `develop` se perdería "Cerrar sesión", que hoy solo vive ahí y en #198 pasa al perfil.

## Criterios de aceptación (#186)

**Ícono**
- [x] El ícono definido reemplaza al provisorio en `icon.svg`, `icon-maskable.svg`, los PNG de 192 y 512 px, el *maskable* de 512 px, el `apple-touch-icon` de 180 px y el favicon `app/icon.svg`.
- [x] Se lee a 16 px y a 48 px, sobre `cream` y sobre `ink`.
- [x] La barra muestra el ícono o el logotipo y es un enlace al inicio con nombre accesible "Cartio, inicio".

**Navegación**
- [x] Layout común con la navegación de cada rol y tamaño, `aria-current="page"` en el destino actual e íconos de 24 px.
- [x] Cada rol ve solo sus destinos; la API sigue siendo la autoridad.
- [x] Los destinos sin pantalla no aparecen (constante).
- [x] La barra inferior fija no tapa contenido ni el aviso de verificación y respeta `env(safe-area-inset-bottom)`.
- [ ] El saludo y el avatar no llevan subrayado.
- [ ] Se borran los "Volver" que sobran.
- [x] `docs/design.md` documenta la navegación y el ícono definitivo.
- [x] Tests de la navegación por rol y axe.

Regla: RN-27 (el admin no ve destinos de cliente).

## Decisiones

Tomadas con el usuario el 2026-12-11:

1. **Rama desde `develop` y cierre después de #198** (ver Trabajo en paralelo).
2. **"Inicio" apagado hasta #81.** Mientras no existan los cartones, "Inicio" y "Comercios" serían la misma ruta (`/`) con dos destinos marcados. La barra muestra "Comercios" (→ `/`) y no "Inicio". #81 enciende "Inicio" y decide la ruta del listado.
3. **Visitante: la barra del cliente con "Ingresar".** En el lugar de "Perfil" (celular) y del avatar (escritorio) va "Ingresar", que lleva al login con `?next=` de la ruta actual.
4. **Dueño, empleado y admin: componente listo, sin montar.** El panel lateral y la configuración de sus destinos se hacen con tests y axe, pero ninguna ruta los monta todavía: no existe ninguna pantalla de esos roles y `/me` solo dice `customer` o `admin` (la web no sabe quién es dueño o empleado). Los montan #85 a #91 y #92 y #93 con sus rutas. Mientras tanto, el admin ve la barra pública sin destinos de cliente (RN-27): "Comercios" y "Perfil".

Decisiones propias del plan (a confirmar al aprobarlo):

5. **Un `AppShell` en el layout raíz, no grupos de rutas.** Mover las páginas a `app/(app)/` y `app/(auth)/` choca con todos los archivos de #198. En su lugar, un componente cliente `AppShell` dentro de `Providers` decide por `usePathname` si muestra la navegación. Sin navegación: ingreso, registro, recuperación, definir contraseña y verificar email (`screens.md`: "sin barra de navegación en el ingreso").
6. **Destinos en una sola configuración pura**, `src/lib/navigation/destinations.ts`: cada destino con su `href`, etiqueta, ícono, roles y un `ready` (la constante que pide el issue). `navigationFor({ status, role })` devuelve qué barra y qué destinos van. Es lo que testea RN-27 sin renderizar, y lo que #198 (U4, accesos del perfil) y los tickets siguientes reusan para no prometer pantallas sin hacer.
7. **Destinos listos hoy:** Comercios (`/`) y Perfil (`/perfil`) en el celular; Comercios y el avatar en el escritorio. Apagados: Inicio (#81), Asistente (#102), Mis sellos (#81), Mi QR (#79). La barra inferior de dos destinos se ve pobre, pero es lo que hay sin prometer pantallas; cada ticket enciende el suyo cambiando `ready`.
8. **Destino actual por prefijo de ruta**: `/comercios/<slug>` marca "Comercios"; `/favoritos` y `/perfil/baja` marcan "Perfil", porque se llega desde ahí.
9. **Íconos de lucide** según `screens.md`: `House` (Inicio), `Store` (Comercios), `Sparkles` (Asistente), `Stamp` o `WalletCards` (Mis sellos, se elige mirando el tablero), `User` (Perfil), `QrCode` (Mi QR). En el panel: `FileText`, `CircleCheck`, `QrCode`, `Users`, `Ellipsis`. Todos ya están en `lucide-react`: no hay dependencias nuevas.
10. **"←" de segundo nivel.** El `ScreenHeader` de #198 queda como el encabezado oficial de las pantallas de segundo nivel (Favoritos, baja, ficha): el artefacto los dibuja con "←". Lo que sobra es el "←" de las pantallas que son destino de la barra (Perfil) y el "Volver al inicio" de términos y privacidad. El de la 404 se queda: es la acción principal de esa pantalla.
11. **PNG del ícono sin dependencias nuevas.** Se rasterizan desde el SVG con un `<canvas>` en el navegador integrado (una página temporal en el scratchpad, que no entra al repo). Si el resultado no queda nítido, se le pide al equipo que los exporte.

## Diseño

### Archivos nuevos (fases 1 y 2)

| Archivo | Qué hace |
| --- | --- |
| `src/lib/navigation/destinations.ts` (+ test) | Destinos, roles, `ready` y `navigationFor`. Test con los cuatro casos (visitante, cliente, admin, sin `/me` todavía) y `rn27 el admin no ve destinos de cliente`. Configuración del panel del dueño y del admin, con todo apagado. |
| `src/lib/navigation/use-active-destination.ts` (+ test) | Destino actual por prefijo de `usePathname`. |
| `src/components/navigation/brand-link.tsx` | Ícono y logotipo "cartio", enlace a `/` con `aria-label="Cartio, inicio"`. |
| `src/components/navigation/bottom-nav.tsx` (+ test) | Barra inferior del celular: `paper`, borde superior, grilla de igual ancho, 60 px más `env(safe-area-inset-bottom)`, ícono de 24 px y etiqueta de 11 px, actual en `blue-soft` con `aria-current="page"`. Oculta desde `md`. |
| `src/components/navigation/top-nav.tsx` (+ test) | Barra superior del escritorio: 72 px, logo, destinos centrados, actual con subrayado `orange` de 3 px (como pide el issue), avatar a la derecha sin subrayado, o "Ingresar". Desde `md`; en el celular queda solo el encabezado con el logo. |
| `src/components/navigation/side-nav.tsx` (+ test) | Panel lateral de 250 px para dueño y admin: título, destinos, actual en `orange-soft` con borde y `shadow-sm`, pie (botón "Abrir Modo caja" o la aclaración del admin). Sin montar (decisión 4). |
| `src/components/navigation/app-shell.tsx` (+ test) | Elige la barra según sesión, rol y ruta; reserva el alto de la barra inferior con `padding-bottom` para que no tape nada; esqueleto de la barra mientras se recupera la sesión, sin saltos. |

Los tests usan `renderWithSession` y MSW como los demás, `expectNoAxeViolations` en cada barra, y navegación con teclado (orden de tabulación y foco visible).

### Archivos que se tocan

- `app/layout.tsx`: monta `AppShell` y agrega `viewportFit: 'cover'` al `viewport` para que `safe-area-inset-bottom` tenga valor en la PWA. #198 cambia otra línea de este archivo: conflicto trivial.
- Fase 3: `public/icons/*`, `app/icon.svg`.
- Fase 4 (después de #198): `app/page.tsx` y su test, `user-nav.tsx` (se borra con su test), el perfil (sin "←"), `app/terminos-y-privacidad/page.tsx`, `email-verification-notice.tsx` (pasa al `AppShell`, debajo del encabezado y arriba del contenido).

## Fases

Cada fase termina con `npm test`, `npm run lint` y `npm run typecheck` en verde, una revisión en el navegador (celular de 375 px y escritorio) y **se detiene para revisión**. Un commit por fase, con permiso.

### Fase 0 — Rama · Estado: hecha

- Rama `feat/186-navegacion-de-la-app` desde `origin/develop` (`0ea850b`), sin upstream hasta el primer push. Este plan entra en el commit de la fase 1.

### Fase 1 — Destinos y barras · Estado: hecha y commiteada

- `destinations.ts` (+ test), `brand-link.tsx`, `bottom-nav.tsx`, `top-nav.tsx` y `side-nav.tsx`, con sus tests y axe en `navigation-bars.test.tsx`.
- `BrandLink` usa el ícono provisorio hasta la fase 3.
- Revisión en el navegador con una página temporal que muestra cada barra con cada rol, borrada al terminar.

Resultado y desviaciones:

- **Sin `use-active-destination.ts`:** el destino actual lo calcula `navigationFor` (función pura) a partir del `pathname`. Así los componentes no leen la ruta y se testea sin renderizar. El `AppShell` de la fase 2 le pasa `usePathname()`.
- **La cuenta no es un destino.** "Perfil" (celular), el avatar (escritorio) e "Ingresar" (visitante) son el lugar de la cuenta, que `navigationFor` devuelve aparte: `checking` (esqueleto del mismo tamaño), `visitor` (login con `?next=` de la ruta actual) o `user` (perfil, actual en `/perfil`, `/perfil/baja` y `/favoritos`).
- **Destinos inciertos, ocultos:** mientras se recupera la sesión o falta el rol de `/me`, solo se muestran los destinos que ven todos los posibles roles. Así nunca aparece un destino de cliente que después desaparece para el admin (RN-27).
- **Rutas previstas:** los destinos apagados (`/inicio`, `/asistente`, `/mis-sellos`, `/mi-qr`, `/panel/*`, `/admin/*`) tienen una ruta tentativa; la confirma el ticket que crea cada pantalla al pasarlo a `ready: true`.
- **Barra superior sin íconos:** los destinos van como texto, como en los tableros de escritorio (Inter 500 de 15 px). Los íconos de 24 px están en la barra inferior y el panel lateral.
- **Avatar:** enlace con `aria-label` "Tu perfil: <nombre>", sin subrayado; marcado en el perfil con borde y `blue-soft`.
- Revisión en el navegador (puerto 5180, porque el 5173 lo usa otro worktree): barra inferior de cliente y visitante, la última línea del contenido queda visible arriba de la barra; barra superior con el subrayado `orange` y el avatar; panel del dueño con el actual en `orange-soft`.
- `next dev` crea `apps/web/AGENTS.md` (reglas de Next para agentes). No entra en este ticket: queda sin commitear hasta que el equipo decida.

### Fase 2 — Layout común · Estado: hecha y commiteada

- `AppShell` en `app/layout.tsx`, `viewportFit: 'cover'`, rutas sin navegación y `padding-bottom` para la barra inferior.
- Test: cada rol ve sus destinos en cada pantalla, el ingreso no muestra barra, el aviso de verificación no queda tapado, axe.
- Revisión en el navegador: listado, ficha, favoritos, perfil e ingreso, como visitante y con sesión; la barra no tapa el último elemento de la lista ni el pie.
- Mientras #198 no entre, el inicio muestra la barra y `UserNav`. Es temporal y no llega a `develop`.

Resultado y desviaciones:

- `app-shell.tsx` (+ test) monta `TopNav`, la pantalla con `padding-bottom` y `BottomNav`; `hasNavigation(pathname)` deja sin barras el ingreso, el registro, la recuperación, el definir contraseña y el verificar email. `layout.tsx` lo monta dentro de `Providers` y suma `viewportFit: 'cover'`.
- **Nombre de la barra inferior:** pasó a "Principal, barra inferior". En el navegador solo se ve una de las dos barras (la otra tiene `display: none`), pero jsdom no carga CSS y axe marcó `landmark-unique` con las dos llamándose "Principal".
- **Alto de las pantallas:** varias usan `min-h-dvh` y, con el encabezado arriba, pasan del alto de la ventana por 56 px. Se ajusta en la fase 4, cuando se tocan esas pantallas (son archivos de #198).
- El esqueleto de la cuenta cubre el tiempo hasta que llega `/me`, no solo el de la sesión.
- Revisión en el navegador (celular de 375 px y escritorio): inicio de visitante con la barra, ingreso sin barra, última línea de términos y privacidad visible sobre la barra, barra superior de escritorio con "Comercios" subrayado en `orange`. No revisé la sesión iniciada en el navegador (no hay API local): la cubren los tests.

### Fase 3 — Ícono definitivo · Estado: hecha y commiteada

- El usuario pasó el SVG final (`tabler-icon-map-pin.svg`: sombrero de cocinero sobre un pin, en cream sobre `orange`, 24 px) y pidió aplicarle el borde y la sombra de los botones.
- **Hecho:** `icon.svg` y `app/icon.svg` (idénticos) con el cuadrado naranja, borde de `ink` y sombra dura, como el provisorio; `icon-maskable.svg` a sangre y sin borde (el sistema recorta) con el ícono en la zona segura del 80 %; PNG de 192, 512 y *maskable* 512 rasterizados con `sharp` (ya instalado por Next, sin dependencias nuevas); `apple-touch-icon.png` de 180 px **a sangre**, porque iOS no admite transparencia y redondea solo. `manifest.ts` sin "provisorios".
- Comparación a 16 y 48 px sobre `cream` y `ink`: se lee en los dos tamaños; sobre `ink` el borde y la sombra se confunden con el fondo y queda el naranja. La captura va en el PR. `BrandLink` ya usa el definitivo, porque apunta a `icon.svg`.

### Fase 4 — Sacar lo provisorio (después de que #198 entre en `develop`) · Estado: hecha salvo el borrado de `user-nav.tsx`, pendiente de permiso

- Rebase sobre `develop`.
- `app/page.tsx` sin `UserNav`; se borran `user-nav.tsx` y su test (con permiso, por ser un borrado). "Cerrar sesión" queda en el perfil (#198, U5); "Favoritos", en los accesos del perfil.
- `EmailVerificationNotice` pasa al `AppShell` para que se vea en todas las pantallas con sesión, no solo en el inicio.
- El perfil sin "←" (es destino de la barra); términos y privacidad sin "Volver al inicio". `ScreenHeader` queda en Favoritos, baja y ficha.
- Los accesos del perfil (U4 de #198) llevan sus propios destinos (`Mi QR` y `Favoritos`) y no leen `ready`: las dos pantallas existen. No se tocan.
- El avatar y el saludo sin subrayado (#198 ya lo arregló en `ac771de`; se verifica que siga así en la barra superior).

Resultado y desviaciones:

- Rebase sobre `develop` (`264ee9f`, con #198, #185, #200 y #201). Conflictos en `layout.tsx` (`themeColor` vuelve a `#fff6e9`, más `viewportFit`), `CHANGELOG.md`, `design.md` y `screens.md`.
- `UserNav` salió del inicio; el aviso de verificación pasó al `AppShell`. Mi QR y Escanear lo explican ellas mismas en el centro y bloquean lo que ofrecen: el shell no lo repite ahí.
- **Mi QR encendido:** #200 creó `/mi-qr`, así que el destino pasó a `ready: true`, solo para el cliente con sesión y en la barra superior (en el celular se abre desde el perfil).
- El perfil es destino de la barra: sin "←". Términos y privacidad sin "Volver al inicio". Favoritos, la baja y la ficha mantienen su `ScreenHeader`. Los "Volver al inicio" de la 404, de Mi QR, de Escanear y de la baja son acciones de pantallas de error o de bloqueo y se quedan.
- `min-h-dvh` de las pantallas con navegación pasó a `flex-1`: el `AppShell` es una columna de alto completo y, si no, cada una pasaba la ventana por el alto del encabezado.
- **Pendiente:** borrar `user-nav.tsx` y `user-nav.test.tsx`, que ya nadie importa (un borrado pide permiso).
- Si #198 se demora mucho, se vuelve a hablar: la alternativa es sacar `UserNav` sobre `develop` y poner "Cerrar sesión" en el perfil acá.

### Fase 5 — Documentación, `/evaluate` y PR · Estado: documentación y `/evaluate` hechos; el PR espera a la fase 4

- `docs/design.md`: componente Navegación (las tres barras, medidas, estados y accesibilidad) en Componentes; el ícono definitivo y fuera de Pendiente.
- `docs/screens.md`: la navegación implementada y sus diferencias (Inicio apagado, visitante con "Ingresar", panel sin montar, subrayado `orange` en la barra superior frente a la píldora `blue-soft` de los tableros de escritorio).
- `CHANGELOG.md` en `[Sin publicar]`.
- `/evaluate`, y PR a `develop` con `Closes #186`.

## Riesgos a vigilar

- **Conflictos con #198:** las fases 1 a 3 no tocan sus archivos salvo una línea de `layout.tsx`. La fase 4 espera a que entre.
- **Tests que buscan `UserNav`:** `app/page.test.tsx` busca "Ingresar" y el saludo. En la fase 2 pueden aparecer dos "Ingresar" (barra y `UserNav`); se ajustan los selectores a su `nav` con `within`, sin aflojar lo que prueban.
- **Saltos al cargar la sesión:** la barra reserva su alto desde el primer render (esqueleto), así el CLS no sube.
- **Tablero contra issue:** el issue pide subrayado `orange` en la barra superior y `screens.md` describe una píldora `blue-soft`. Se sigue el issue y queda anotado en `screens.md` › Diferencias.

## Fuera de alcance

- Las pantallas de Inicio, Mis sellos, Mi QR, Asistente, panel del dueño, Modo caja y administración (#79 a #102): cada una enciende su destino.
- Saber si alguien es dueño o empleado: lo trae el selector de comercio de #85.
- El footer con "Términos y privacidad" (#187).
