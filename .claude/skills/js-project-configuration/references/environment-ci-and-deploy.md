# Entorno, scripts, CI y despliegue

## Variables de entorno
- `apps/api/.env.example` y `apps/web/.env.example` están versionados, con valores ficticios y un comentario por variable (obligatoria o no, secreta o no). Cada variable nueva entra ahí en el mismo cambio.
- El `.env` real no se toca: lo bloquean los hooks y AGENTS.md lo pide.
- En desarrollo, `node --env-file-if-exists=.env` (sin `dotenv`). En Render, las variables las carga el panel de la plataforma.
- Logueá solo un resumen al arrancar (entorno, puerto, nivel de log). Nunca `process.env`.

### Validación al arrancar (Zod 4)
```ts
// apps/api/src/config/env.ts
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  WEB_ORIGIN: z.url(),
  BUSINESS_TZ: z.string().default('America/Argentina/Buenos_Aires'), // RN-40
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  JWT_SECRET: z.string().min(32),
  QR_TOKEN_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
});
export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const r = EnvSchema.safeParse(source);
  if (!r.success) {
    // nombres de variables y motivo; nunca los valores
    const problemas = r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuración inválida: ${problemas}`);
  }
  return r.data;
}
export const env = parseEnv(process.env);
```
```ts
it('rechaza DATABASE_URL con protocolo incorrecto', () => {
  expect(() => parseEnv({ NODE_ENV: 'test', DATABASE_URL: 'mysql://x' })).toThrow(/DATABASE_URL/);
});
```
En Zod 4 se usa `z.url()`, no `z.string().url()`, que está deprecado.

### Web (Next.js): build-time vs runtime
- Todo `NEXT_PUBLIC_*` se hornea en `next build` y es público. Ningún secreto va con ese prefijo; cambiar uno exige volver a desplegar.
- Solo de servidor (las lee `generateMetadata` de la ficha, ADR 0013): `API_ORIGIN` y `PROXY_SECRET`. Sin prefijo, validadas con Zod en el `env.ts` de la web.
- La web no tiene secretos. Las claves de los proveedores de IA (una por proveedor, ADR 0015), Supabase y Mailjet viven solo en la API.
- Como Vercel reescribe `/api/*` hacia Render, la web llama a rutas relativas (`/api/v1/...`) y no necesita una URL de API por entorno.

## Scripts como API del repo
Los de la raíz están en `package.json` y se documentan en AGENTS.md. Convenciones:
- Cada workspace expone los scripts que necesita (`dev`, `build`, `test`, `lint` y `typecheck`). La raíz los orquesta así (#28, #29):
  - `build`, `test` y `typecheck` usan `node scripts/run-workspaces.mjs <script>`: corren en los workspaces que lo definen y **fallan si ninguno lo define**. `--if-present` daba verde sin correr nada. `test` corre antes los tests de `scripts/`;
  - `lint` corre `eslint .` y `format:check` sobre todo el repo en una sola pasada, incluido `scripts/`.
- Sin `npx` en los scripts (los binarios locales ya están en el PATH) y sin dependencias globales implícitas.
- Hooks locales (husky + lint-staged) solo para feedback rápido. El CI es la autoridad.
- Un script nuevo que todos usen se agrega a la sección Comandos de AGENTS.md.

## CI (GitHub Actions)
Crear o cambiar workflows requiere confirmación. Este es el esqueleto recomendado:
```yaml
# .github/workflows/ci.yml
name: ci
on:
  pull_request:
  push: { branches: [main] }
permissions: { contents: read }
concurrency: { group: ci-${{ github.ref }}, cancel-in-progress: true }

jobs:
  verify:
    runs-on: ubuntu-24.04
    timeout-minutes: 20              # los tests de integración levantan PostgreSQL con Testcontainers
    steps:
      - uses: actions/checkout@<sha>     # acciones fijadas por SHA; Dependabot las actualiza
        with: { persist-credentials: false }
      - uses: actions/setup-node@<sha>
        with: { node-version-file: .nvmrc, cache: npm }
      - run: npm ci
      - run: npm audit signatures
      - run: npm run agents:check        # .claude/ al día con .agents/
      - run: npm run typecheck
      - run: npm run lint
      - run: npm test
      - run: npm run build
      - run: npm audit --omit=dev --audit-level=high
```
- Cacheá el caché de descargas de npm (`cache: npm`), nunca `node_modules`.
- Permisos mínimos (`contents: read`) y nada de secretos en jobs de PRs de forks.

## Despliegue en Render (API)
- Build: `npm ci --include=dev && npm run build -w apps/api` (con `ONNXRUNTIME_NODE_INSTALL=skip` en Render, #31). Start: `node apps/api/dist/server.js`.
- Variables de entorno en el panel de Render; ningún `.env` en el repo ni en el artefacto.
- Render manda `SIGTERM` al redeployar: el proceso tiene que apagarse en orden (ver `node-backend-engineering`).
- El plan gratuito duerme la API después de 15 minutos sin tráfico. No uses `setInterval` para mantenerla despierta ni para crons.
- Docker (`docker-compose.yml`) es solo para el entorno local: PostgreSQL, pgAdmin y Mailpit.

## Antipatrones
Lockfile sin versionar o editado a mano · `npm install` en CI · versión de Node implícita · techo de major para npm con `engine-strict` · install scripts sin allowlist · `--ignore-scripts` global como política · aprobar scripts sin revisar · sin cooldown, o un cooldown del bot menor que el de npm · dependencias Git o URL · `npm audit fix --force` automático · creer que audit detecta malware nuevo · overrides sin motivo ni fecha · paquetes para funciones triviales de la plataforma · `zod` en devDependencies · dependencias instaladas en la raíz cuando las usa un solo workspace · secretos en `NEXT_PUBLIC_*` · `process.env` logueado · `z.string().url()` en Zod 4 · `dotenv` por inercia · `npx` en scripts · servicios pagos (proyecto de curso).

## Definition of Done
- Node 26 fijado; un solo lockfile; `npm ci` limpio desde un clon nuevo.
- Dependencias nuevas confirmadas, exactas, en el workspace correcto y con sus install scripts aprobados.
- `.env.example` actualizado; entorno validado al arrancar, con test del esquema; ningún secreto en el bundle ni en los logs.
- CI con typecheck, lint, test, build y `agents:check` en verde.
- AGENTS.md y CONTRIBUTING.md actualizados si cambió un comando o una política.
