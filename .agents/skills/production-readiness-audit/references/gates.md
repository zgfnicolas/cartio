# Gates automáticos

Se corren sobre el commit auditado. Los que valgan la pena quedan propuestos como jobs del CI (`cicd-github-actions`); sumarlos requiere confirmación, y cualquier herramienta nueva es una dependencia.

## Ya existentes en el repo
```bash
npm ci
npm run agents:check
npm run typecheck
npm run lint
npm test                 # incluye los tests que citan RN-01, RN-02, RN-03, RN-10, RN-11...
npm run build
npm audit signatures
npm audit --omit=dev --audit-level=high
```
Si un test de una regla inviolable no existe, eso ya es un hallazgo (P1 o P0 según la regla).

## Secretos en el bundle de la web
El navegador no recibe secretos: todo `NEXT_PUBLIC_*` es público (`js-project-configuration`). Buscá en lo que se sirve al navegador (`apps/web/.next/static`), no en el código fuente. `PROXY_SECRET` y `API_ORIGIN` se leen en el servidor y no pueden aparecer ahí.
```bash
npm run build -w apps/web
# claves de Groq, secretos de Supabase, cadenas de conexión, claves privadas
! grep -rAt "gsk_[A-Za-z0-9]{20,}|sb_secret_|service_role|postgres(ql)?://|-----BEGIN [A-Z ]*PRIVATE KEY" apps/web/.next/static \
  || { echo "posible secreto en el bundle"; exit 1; }
# source maps publicados
! find apps/web/.next/static -name '*.map' | grep -q . || { echo "hay source maps en el build"; exit 1; }
```
- Revisá también los nombres de las variables: un `NEXT_PUBLIC_*` que se llame `*_KEY`, `*_SECRET` o `*_TOKEN` es sospechoso aunque el valor no matchee.
- Historial de Git: si se sospecha que una clave entró en algún commit, se da por comprometida aunque ya no esté (gitleaks lo busca en todo el historial).

## Placeholders y contenido de prueba
```bash
! grep -rEni "lorem ipsum|TODO:|FIXME|test@test|hello@yourdomain" apps/web/src apps/web/app \
  || { echo "placeholders en la web"; exit 1; }
```
- Los datos de demo son ficticios a propósito (`docs/sad.md`). Lo que se busca es texto de relleno en la interfaz, no los datos del seed.
- `example.com` aparece legítimamente en `docker-compose.yml` y en los `.env.example`: no lo busques fuera de `apps/web/src`.

## Headers y respuestas
Contra la URL desplegada:
```bash
curl -sI https://<proyecto>.vercel.app/ | grep -iE "strict-transport-security|content-security-policy|x-content-type-options|referrer-policy|permissions-policy"
curl -sI https://<proyecto>.vercel.app/api/v1/<ruta-con-datos-de-usuario> | grep -iE "cache-control|x-powered-by"
```
- Las respuestas con datos de un usuario llevan `Cache-Control: no-store` (docs/sad.md) y no exponen `X-Powered-By` (helmet).
- La CSP se deriva de los terceros reales: las tiles de OpenStreetMap, Supabase Storage para las imágenes y la propia API (`web-compliance-readiness`).
- `Permissions-Policy` deja la cámara y la ubicación solo para el propio sitio.
- La 404 es real (`app/not-found.tsx`, status 404): se revisa que la pantalla sea útil y lleve `noindex` (`semantic-html-seo-a11y`).

## Accesibilidad y flujos (E2E)
Si el proyecto suma Playwright (es una dependencia: proponelo), estos tests cubren lo automatizable:
```ts
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("pantallas clave sin violaciones WCAG A/AA", async ({ page }) => {
  for (const route of ["/", "/login", "/register"]) {
    await page.goto(route);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations, route).toEqual([]);
  }
});

test("el canje no se duplica con doble toque", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/redemptions")) requests.push(r.url()); });
  // ...login de un cliente de demo con sellos suficientes y navegación a la recompensa
  await page.getByRole("button", { name: /redeem/i }).dblclick();
  await expect(page.getByRole("status")).toBeVisible();
  expect(requests).toHaveLength(1);   // y en el servidor, Idempotency-Key (docs/sad.md)
});
```
- axe encuentra una parte de los problemas. El teclado, el lector de pantalla y el zoom se prueban a mano (checklist).
- Los proyectos `mobile-chrome` y `mobile-safari` de Playwright emulan, pero no reemplazan un celular real con la cámara y el GPS.

## Performance de laboratorio
- Lighthouse en modo móvil sobre la portada, el listado con filtros y la ficha de un comercio, contra la URL de Vercel con la API ya despierta.
- Medilo dos veces: con la API dormida (primer pedido) y despierta. La diferencia es el costo del plan gratuito de Render; se mitiga despertándola antes de la demo, no con un keep-alive.
- Umbrales y presupuestos: `web-rendering-performance`.
