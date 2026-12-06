# apps/web

PWA de Cartio: Next.js (App Router) + React + TypeScript, Tailwind CSS 4 + shadcn/ui, TanStack Query, Leaflet. Estilo y tokens: docs/design.md. Decisión y límites: docs/adr/0013-nextjs-frontend.md.

La base y la PWA las armó #69 (docs/plans/69-web-base-and-pwa.md).

**Solo frontend.** No accede a la base, no tiene reglas de negocio y no importa nada de `apps/api`. Los datos salen de la API de Express, con el cliente tipado de `packages/shared` (ADR 0011).

```
app/                 # rutas: las carpetas que forman la URL van en español (verificar-email, comercios/[slug]);
                     # los grupos, en inglés: (public), (customer), (merchant), (admin). También manifest.ts e icon.svg
proxy.ts             # solo headers: CSP con nonce por pedido; no toca /api ni protege rutas
next.config.ts       # headers fijos, imágenes sin optimizar y rewrite de /api solo en desarrollo
src/
├── features/        # explore, merchant, stamps, reviews, assistant, dashboard, auth
├── components/ui/   # componentes base (botón, badge, tarjeta, esqueleto, campo, input, diálogo); ver abajo
├── lib/             # cn, headers de seguridad; después, cliente HTTP tipado, sesión en memoria y lector del SSE
└── styles/          # globals.css con los tokens (@theme)
public/              # sw.js (service worker propio), offline.html, icons/ y el .wasm del lector de QR (copiado en el build)
test/                # setup de Vitest, el servidor de MSW y el helper de axe (axe.ts)
```

- **Servidor y navegador:** el servidor de Next solo arma el HTML sin datos y los metadatos de la ficha (`generateMetadata`). Todo lo demás, incluidas las pantallas con sesión, el mapa y el lector de QR, son Client Components.
- **Prohibido:** Server Actions, Route Handlers con lógica, el optimizador de `next/image` (`images.unoptimized: true`) y `next/og`.
- **Variables:** solo `NEXT_PUBLIC_*` llega al navegador. `API_ORIGIN` y `PROXY_SECRET` son solo de servidor.
- **`packages/shared`:** la web usa su `dist`. `npm run dev` lo recompila con `tsc -b --watch` al lado de `next dev`.

En desarrollo, la web corre en `http://localhost:5173` y un rewrite de `next.config.ts` reenvía `/api` a `http://localhost:3000`, como hace Vercel en producción. Para probar la cámara y el GPS desde un celular: `npm run dev:https` (`next dev --experimental-https`, con un certificado de mkcert que hay que instalar en el celular). Los certificados quedan en `apps/web/certificates/` y no se suben al repositorio (`.gitignore`).

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` (raíz) | Compila `packages/shared` y levanta `shared` en modo watch, la API (`:3000`) y la web (`:5173`) |
| `npm run dev:https` (raíz) | Igual, con la web en `https://localhost:5173` |
| `npm run build -w apps/web` | Compila `packages/shared` y después `next build` (lo mismo que corre Vercel) |
| `npm run start -w apps/web` | Sirve el build en `:5173`, sin rewrite de `/api` |
| `npm test -w apps/web` | Vitest con jsdom; MSW hace fallar cualquier pedido sin handler |

## Componentes base

En `src/components/ui/`, escritos a mano sobre los componentes `new-york` de shadcn/ui y adaptados a docs/design.md (borde de 2 px, sombra dura, hover que sube, active que baja). Cada uno vive al lado de su `*.test.tsx`.

- `Button` (variantes `default`, `secondary`, `blue`, `destructive`; tamaños `default` y `cashier`; `asChild`; `loading` solo desde Client Components), `Badge`, `Card`, `Skeleton`.
- `Field` + `FieldLabel` + `Input` + `FieldDescription` + `FieldError`: el campo conecta `id`, `aria-describedby` y `aria-invalid` solo. `<Field error={errors.email?.message}>` sirve con React Hook Form.
- `Dialog` sobre Radix. Necesita `StyleNonce` (ya montado en `app/layout.tsx`) para que la CSP deje pasar el `<style>` que inserta al trabar el scroll.
- El foco lo dibuja la regla global `:focus-visible` de `globals.css`: un componente nuevo no lleva su propio `outline-none` (`focus-ring.test.ts` lo verifica).
- Textos de más de un tamaño propio (`text-display`, `text-h1`) se combinan con `cn()`, que ya los conoce.

**Accesibilidad en un test.** `expectNoAxeViolations` corre axe-core sobre un elemento y lanza un error con las reglas que falla:

```tsx
import { render } from '@testing-library/react';
import { expectNoAxeViolations } from '../../../test/axe';

it('no tiene violaciones de accesibilidad', async () => {
  const { container } = render(<Button>Guardar</Button>);
  await expectNoAxeViolations(container);
});
```

jsdom no calcula colores ni tamaños, así que `color-contrast` y `target-size` están apagadas en ese helper: se miden en Chromium (E2E con `@axe-core/playwright`). Para un diálogo abierto, pasá `document.body`, porque Radix lo monta en un portal.

## Service worker y headers

- **Service worker** (`public/sw.js`): se registra solo en producción. Guarda `/_next/static/*` al usarlos y precarga `offline.html`; nunca guarda páginas ni intercepta `/api`. Para publicar un cambio de lógica del SW, subí `VERSION` en `sw.js`: la caché vieja se borra al activarse.
- **CSP:** la arma `proxy.ts` con un nonce nuevo por pedido, y Next lo pone en sus scripts. Por eso todas las páginas se renderizan por pedido (`connection()` en el layout raíz). Un script o estilo inline propio necesita el nonce (`(await headers()).get('x-nonce')`). Un origen nuevo (tiles del mapa, bucket de Supabase) se suma en `src/lib/security-headers.ts`, con su test.
