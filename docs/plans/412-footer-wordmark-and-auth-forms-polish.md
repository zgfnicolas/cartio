# Plan #412: Wordmark en el footer y limpieza de formularios de sesión y alta de comercio

- **Issue:** [#412](https://github.com/zgfnicolas/cartio/issues/412)
- **Rama:** `feat/412-ajuste-footer-wordmark-formularios-auth`
- **Alcance:** 100 % frontend (`apps/web`) y documentación (`docs/screens.md`, `docs/design.md`, `CHANGELOG.md`). Sin cambios de API ni de base de datos.

## Objetivo

Ajustar el pie de página global (`AppFooter`), corregir el corte visual en el límite entre `AuthShell` y `AppFooter`, y simplificar las pantallas `/ingresar`, `/registrarse` y `/sumar-comercio`.

## Cambios planificados

1. **`AppFooter` (`apps/web/src/components/navigation/app-footer.tsx`):**
   - Quitar la columna izquierda del ícono `/icons/icon.svg` y expandir las 3 secciones (`Sobre nosotros`, `Descubrí`, `Contacto`) en `sm:grid-cols-2 lg:grid-cols-3 lg:gap-12`.
   - Debajo de la barra legal inferior, agregar el wordmark decorativo `Cartio` (`aria-hidden="true"`) centrado en naranja (`text-orange`, `font-display font-extrabold`) con escala fluida accesible `clamp(3.5rem, 2rem + 8vw, 8.5rem)` (`max / min = 2.43 <= 2.5`, WCAG 1.4.4; contraste `#ff6125` sobre `#111111` = 6,28:1). No usa `<h1>`–`<h6>` para no alterar la jerarquía de encabezados.
2. **`AuthShell` y `AuthFooter` (`apps/web/src/components/auth/auth-layout.tsx`):**
   - Eliminar el `<TicketDivider variant="checker-orange" className="border-b-0" />` duplicado de ambas ramas de la columna izquierda de escritorio en `AuthShell`, que generaba un escalón contra el `TicketDivider` superior de `AppFooter`.
   - Aumentar el relleno vertical de `<main>` a `py-10 sm:justify-center sm:py-14` para dejar aire sobre el pie.
   - Agregar `showMenuLink?: boolean` (por defecto `true` para conservar `/demo`) y eliminar la prop sin uso `showMerchantOnboardingLink` en `AuthFooter`.
3. **`/ingresar` (`apps/web/app/ingresar/page.tsx`, `apps/web/src/components/auth/login-form.tsx`):**
   - Reemplazar el título y la bajada visibles arriba de `<AuthCard>` por `<h1 className="sr-only">Iniciar sesión</h1>` (igual que la vista del formulario de `/registrarse`).
   - Quitar `<AuthFooter>` debajo de `<AuthCard>`.
   - Reemplazar `"Probar demo en un clic"` por `"Probar demo"` con el ícono `Play` adelante.
4. **`/registrarse` (`apps/web/src/components/auth/register-screen.tsx`):**
   - Quitar `<AuthFooter showMerchantOnboardingLink />` debajo de `<AuthCard>`, manteniendo el `ScreenHeading` `sr-only` `"Crear cuenta"` para accesibilidad y foco al volver desde `"Usar otro email"`.
5. **`/sumar-comercio` (`apps/web/src/components/auth/merchant-onboarding-screen.tsx`, `apps/web/app/sumar-comercio/page.tsx`):**
   - Quitar el párrafo `"Dejanos los datos básicos..."`, dejando solo `<h1>Sumá tu comercio a Cartio</h1>`.
   - Pasar `showMenuLink={false}` a `<AuthFooter>` para omitir `"Ver el menú sin cuenta"` y conservar únicamente el texto de revisión junto al enlace `"Términos y privacidad"`.
6. **Tests y documentación:**
   - Actualizar `app-footer.test.tsx`, `login-form.test.tsx`, `register-screen.test.tsx` y `merchant-onboarding-screen.test.tsx`.
   - Sincronizar `docs/screens.md`, `docs/design.md` y `CHANGELOG.md` (`## [Sin publicar]`).

## Verificación acotada

- Prettier sobre los archivos tocados y `npm run lint:changed`.
- `npm run typecheck -w apps/web`.
- `npm test -w apps/web --` sobre los tests puntuales afectados y `npm run test:web:changed`.
- `npm run build -w apps/web`.
- Revisión `/evaluate` con los 6 agentes antes de commit, push y PR a `develop`.
