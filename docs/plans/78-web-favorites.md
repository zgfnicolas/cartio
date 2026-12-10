# Plan: favoritos en la web (#78)

Fecha: 2026-12-10 · Spec 9 (#22) · Rama: `feat/78-favoritos-en-la-web`
Estado: completo, verificado y pendiente de revisión antes del commit.

## Objetivo y alcance

Un cliente con sesión marca y desmarca comercios desde las tarjetas del listado y desde la ficha, con respuesta optimista y rollback ante error; consulta su lista en `/favoritos` (HU-22). La UI debe funcionar también para clientes con email sin verificar (RN-22), incluidos dueños y empleados que conservan el rol global `customer` (RN-08, RN-27).

Fuera de alcance: modificar la API, agregar favoritos a los DTO públicos o a los metadatos de la ficha, paginar la lista, persistir favoritos en el navegador, crear navegación global nueva, mapa y reseñas de la ficha (#77). No hay migraciones ni dependencias nuevas.

## Base existente

- API de favoritos del módulo `merchants` (#48): `GET /api/v1/me/favorites` devuelve `{ items: FavoriteMerchant[] }`, ordenados por fecha descendente y solo con comercios activos; `PUT` y `DELETE /api/v1/me/favorites/:merchantId` son idempotentes, responden `204`. Todas las respuestas son `no-store`; el `PUT` de un comercio inexistente o desactivado responde `404`. El identificador es UUID, no el slug.
- `packages/shared/src/favorites.ts`: `favoriteListResponseSchema` y `FavoriteMerchant` (los campos de `MerchantCard` más `favoritedAt`). La tarjeta pública y la ficha ya proveen los datos necesarios para representar un favorito optimista.
- `apps/web/src/lib/api/client.ts`: `get`, `put` y `delete`, con `auth: true`, validación de respuesta, manejo de refresh y `cache: 'no-store'`. `SessionProvider` limpia la caché de TanStack Query al cerrar o cambiar de usuario. `RequireSession` redirige al login con `next`.
- `MerchantCard` es un enlace completo a `/comercios/[slug]`; `MerchantsDirectory` usa `useInfiniteQuery` para tarjetas públicas; `MerchantProfileScreen` recibe la ficha pública. `UserNav` existe solo en el inicio. Se respetan sus patrones y los tokens de `docs/design.md`.

## Decisiones para revisar

1. **Una sola fuente de verdad privada.** `useFavorites` consulta `GET /me/favorites` con una clave dedicada `['me', 'favorites']`, `enabled` solo con sesión autenticada; para visitante o mientras se restaura la sesión no se consulta la API. `Set` de UUIDs derivado de `items` para pertenencia. No agregar `isFavorite` al resultado de `/merchants` ni de `/merchants/:slug`: esas rutas son públicas y pueden estar cacheadas.
2. **Botón separado del enlace.** La tarjeta mantiene el enlace a la ficha, pero el corazón de favorito será un `<button type="button">` **hermano del enlace** dentro de la tarjeta, posicionado en la esquina superior derecha, no anidado en un `<a>`. Un componente compartido `FavoriteButton` sirve también en la ficha. Tendrá área táctil de al menos 44 × 44 px, foco visible, `aria-pressed` y nombre que incluya el comercio (`Agregar <nombre> a favoritos` / `Quitar <nombre> de favoritos`); el ícono será decorativo y el estado no dependerá solo del color. Usar un botón de alternancia, no un `switch` ni un checkbox: es una acción sobre un recurso, no una preferencia de formulario. No romper la imagen con proporción reservada ni la mecánica de `Card`.
3. **Visitante y estado desconocido.** El visitante puede descubrir la acción; tocarla abre `/ingresar?next=<ruta actual>` sin hacer un `PUT` ni fingir que marcó. Durante `checking` o mientras carga la lista privada, no se muestra un corazón desmarcado que pueda parpadear como marcado: usar control reservado en estado de carga/no interactivo. Si falla `GET /me/favorites`, mostrar error y `Reintentar` sin asumir que ningún comercio es favorito; el listado público y la ficha siguen disponibles. Con sesión, no exigir email verificado; la API decide autorización.
4. **Mutaciones optimistas con rollback acotado.** `useToggleFavorite` usa `PUT` si no estaba y `DELETE` si estaba, siempre con UUID y `auth: true`. `onMutate` cancela el GET privado en vuelo, actualiza esa lista de inmediato (al agregar, con tarjeta/ficha + `favoritedAt` temporal; al quitar, elimina solo ese id) y devuelve el estado previo **de ese comercio**. Si la petición falla, restaura solo ese id, muestra el error en una región `role="alert"`/aviso accesible y ofrece reintentar. Mientras la mutación de ese comercio está pendiente, bloquear otro toque sobre el mismo id; operaciones simultáneas sobre *distintos* comercios no deben pisarse con un rollback de lista completa. Al finalizar, invalidar la query privada para recuperar el orden y datos definitivos de la API, sin invalidar las consultas públicas. Si al volver del login el usuario cambia, la caché privada ya se limpia en `SessionProvider`.
5. **Lista privada `/favoritos`.** Página con título propio `Favoritos | Cartio`, `robots: noindex`, `h1` y `RequireSession`; usa las mismas tarjetas y el mismo control de quitar. Si la lista está vacía, explica el primer uso y enlaza al listado; si la API falla, muestra `Reintentar`; durante carga, esqueleto de tarjetas. Al quitar uno, desaparece optimistamente; si falla, vuelve a aparecer. Un enlace `Favoritos` en `UserNav` para clientes autenticados permite encontrarla (y la ficha ofrece navegación de regreso al listado). No enviar lista ni identidad al servidor Next para armar HTML o metadata.
6. **Feedback sin ruido.** Estados pendientes y error locales al comercio que se tocó, con aviso de error persistente y accesible; el botón conserva el foco al cambiar su estado, incluso si desaparece de la lista se gestiona el foco hacia la lista/estado vacío. Evitar una región viva por cada tarjeta y evitar anunciar la carga repetidamente. Textos en español rioplatense sin depender de un ícono.

## Implementación propuesta

| Lugar | Cambio |
| --- | --- |
| `apps/web/src/lib/favorites/use-favorites.ts` | `favoriteKeys`, GET privado y mutación optimista con rollback acotado; convierte tarjeta/ficha a `FavoriteMerchant` para la actualización inmediata. |
| `apps/web/src/components/favorites/favorite-button.tsx` | Botón accesible reutilizable, estado pendiente, invitación al login y mensaje de error. |
| `apps/web/src/components/merchants/merchant-card.tsx` | Control hermano del enlace (prop opcional para mantener usos existentes), sin anidar interacciones. |
| `apps/web/src/components/merchants/merchants-directory.tsx` | Combina la pertenencia privada con las tarjetas públicas sin cambiar su query ni su paginación. |
| `apps/web/src/components/merchant-profile/merchant-profile-screen.tsx` | Control de favorito para el comercio cargado; omitirlo en error/404. |
| `apps/web/app/favoritos/page.tsx` y `src/components/favorites/favorites-screen.tsx` | Ruta privada, estados de carga/vacío/error y lista de tarjetas. |
| `apps/web/src/components/auth/user-nav.tsx`, `apps/web/src/lib/routes.ts` | Enlace visible a `/favoritos` para cliente con sesión y ruta centralizada. |
| `CHANGELOG.md` | Entrada en `[Sin publicar]`. |

El detalle de archivos puede ajustarse sin cambiar el contrato ni el alcance; no tocar `packages/shared` ni `apps/api` salvo que una verificación revele un bloqueo real que requiera replantear el plan.

## Fases y pruebas

### Fase 1 — Datos privados y mutación · Completa

- Implementar query privada y mutación sobre el cliente HTTP existente, con `favoriteListResponseSchema`, UUID en el path y `auth: true`; resolver proyección desde tarjeta y ficha sin duplicar estructuras.
- Tests de hook con Vitest + MSW: visitante no consulta; cliente sin verificar sí; un `GET` pendiente no se confunde con lista vacía; alta y baja actualizan de inmediato, confirmación `204` y refetch final; error de PUT/DELETE restaura el estado anterior; dos comercios mutados a la vez no se pisan; al cerrar/cambiar usuario la caché privada no aparece en la sesión siguiente.
- Verificar tests afectados, lint y typecheck. Detenerse al finalizar la fase si el flujo del repo exige revisión.

### Fase 2 — Botón en tarjeta y ficha · Completa

- Integrar `FavoriteButton` sin botones dentro de enlaces, con `aria-pressed`, nombre contextual, foco y tamaño táctil; estado de sesión, carga y error explícitos.
- Tests Testing Library + MSW: marcar/desmarcar desde listado y ficha, clic en corazón no navega a la ficha, enlace de la tarjeta sigue navegando, visitante vuelve a la URL de origen tras login, rollback visible ante error y reintento, `axe` en ambos contextos y teclado.
- Verificar tests afectados, lint y typecheck; revisión manual del render móvil/escritorio cuando se implemente.

### Fase 3 — Página, navegación y cierre · Completa

- Crear `/favoritos`, agregar enlace a la navegación de sesión y documentación visible en `CHANGELOG.md`.
- Tests de pantalla: sesión requerida y `next`, loading, vacío con link a `/`, error y reintento, quitar optimista con rollback, comercio desactivado ausente en la lista del servidor, `axe`, nombre de página y navegación por teclado. No probar reglas de API ya cubiertas por sus tests de integración.
- Ejecutar `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` y formato; revisar manualmente seguridad de caché, accesibilidad y alcance contra #78 y la spec #22. Parar antes del commit; commit, push y PR requieren nuevas confirmaciones.

## Resultado y desviaciones

- El error de una mutación se lee de la caché de mutaciones de TanStack Query (`useMutationState`): en `/favoritos` la tarjeta se desmonta al quitarla optimistamente y, si el `DELETE` falla, el botón restaurado debe conservar el aviso y el reintento. Un reintento nuevo queda último en esa caché y reemplaza el error al confirmarse.
- El nombre accesible del botón es `Favorito de <comercio>` y el estado lo comunica `aria-pressed`; no cambia entre "Agregar" y "Quitar" porque la guía de accesibilidad desaconseja repetir en el nombre un estado que ARIA ya expone.
- Si la API responde `403` al leer favoritos (un admin, que no puede usarlos por RN-27), el control se oculta y el listado público no muestra un error recuperable. El enlace a `/favoritos` tampoco se muestra al admin.
- Al quitar el último favorito con teclado, el foco se traslada al enlace `Descubrir comercios`; si quedan otros, a la primera acción de la lista. Así no cae al `body`.
- La revisión manual en navegador quedó reemplazada por cobertura de jsdom/axe y teclado en tests: levantar datos reales habría exigido operar la base local con seed, operación que requiere permiso explícito. No se modificó la base ni Docker.

## Riesgos a vigilar

- **Datos privados:** no revelar favoritos en respuestas públicas ni mostrar favoritos de una sesión anterior durante `checking`, cambio de usuario o error.
- **Concurrencia de UI:** evitar restaurar una instantánea completa de la lista al fallar una sola operación y evitar dobles pulsaciones sobre el mismo comercio.
- **Accesibilidad:** el control debe estar fuera del enlace, no alterar la acción del link y distinguir correctamente seleccionado, pendiente y error.
- **Datos desactualizados:** la tarjeta optimista es provisional; la invalidación vuelve a pedir la lista y puede omitir un comercio que fue desactivado entretanto (RN-24).

## Nota de orientación web

Se consultó `modern-web-guidance`: el control `switch` no aplica a una acción de favorito y tiene soporte limitado fuera de Safari; para esta interacción corresponde un botón nativo de alternancia con estado accesible. La guía de accesibilidad exige evitar controles anidados, nombres inequívocos y foco visible. No se instala ningún polyfill.
