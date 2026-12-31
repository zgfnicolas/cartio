# 431 — Quita el badge de estado repetido en la franja del panel del dueño

- **Issue:** `#431`
- **Rama:** `fix/431-quita-badge-estado-panel-dueno`
- **Alcance:** solo `apps/web` y documentación (`docs/screens.md`, `CHANGELOG.md`). Sin cambios en la API, la base ni `@cartio/shared`.
- **Reglas referenciadas:** `RN-41`. El estado abierto o cerrado se sigue mostrando en la tarjeta "Estado de la ficha" de "Perfil y horarios"; la regla no cambia.

## Objetivo

El `#427` sumó, al inicio de `<main>` de `OwnerPanelShell`, una franja "Comercio activo" con el logo, el nombre y el badge `Abierto ahora`/`Cerrado`. En "Perfil y horarios" ese badge repite el de la tarjeta "Estado de la ficha" (`owner-profile-screen.tsx`). La franja queda solo con el logo y el nombre, en todas las pantallas del panel.

## Cambios

1. **`apps/web/src/components/owner/owner-panel-shell.tsx`:**
   - quita el `<Badge>` de la franja y el comentario de RN-41 que lo acompaña;
   - quita `const openNow = profile.data?.openNow;`;
   - quita el import de `Badge` si queda sin uso;
   - deja `useOwnerProfile`, que sigue dando `logoUrl` y `slug`.
2. **`apps/web/src/components/owner/owner-panel-shell.test.tsx`:**
   - ajusta el test que espera `Cerrado` en la franja (línea 101 aprox.) para que verifique que la franja **no** muestra estado;
   - renombra el test `rn41 muestra Abierto ahora en Comercio activo…` a uno que verifique la franja sin badge, conservando la verificación del sidebar contraído desde `localStorage`;
   - conserva el parámetro `openNow` del fixture, porque arma la respuesta simulada de `owner-profile`: cada test usa el valor que haría aparecer el badge (`true` → "Abierto ahora", `false` → "Cerrado") y verifica que no está.
3. **`owner-profile-screen.tsx`:** sin cambios. Si hay un test que cubra la tarjeta "Estado de la ficha" (`rn41 …`), se confirma que sigue pasando.
4. **`docs/screens.md`:** en la tabla de navegación (fila del dueño) y en la sección "Panel del dueño", la franja queda descripta como "`MerchantLogo` y nombre del comercio", sin `Abierto ahora`/`Cerrado`, citando `#431`.
5. **`CHANGELOG.md`:** en `[Sin publicar]` › Cambiado: "Quita el badge de estado repetido de la franja Comercio activo del panel del dueño; el estado queda en la tarjeta Estado de la ficha (`#431`)".

## Fuera de alcance

- Rediseñar la tarjeta "Estado de la ficha" o la franja.
- Cambiar el badge de estado de la ficha pública `/comercios/[slug]`.

## Verificación acotada

- `npm run lint:changed`
- `npm run typecheck -w apps/web`
- `npx vitest run src/components/owner/owner-panel-shell.test.tsx src/components/owner/owner-profile-screen.test.tsx` en `apps/web` (o `npm run test:web:changed`)
- Revisión visual de `/panel/[merchantId]` en escritorio y en celular.
