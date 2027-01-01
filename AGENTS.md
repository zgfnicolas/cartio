# AGENTS.md

## Proyecto
Cartio: menús de comercios gastronómicos, sellos por visita con QR, reseñas verificadas y un asistente de IA. Producto: docs/prd.md. Vocabulario del dominio y su nombre en el código: [GLOSSARY.md](GLOSSARY.md). Proyecto de curso: solo servicios gratuitos.

## Comandos
```bash
nvm use                 # Node 26
docker compose up -d    # PostgreSQL (PostGIS + pgvector), pgAdmin, Mailpit
npm ci                  # dependencias (nunca npm install en CI)
npm run dev             # web :5173 y API :3000
npm run build           # compila los workspaces (shared, API y web); falla si no corre nada
npm test                # tests de scripts/ y de los workspaces; falla si no corre nada
npm run lint            # ESLint + Prettier en todo el repo
npm run lint:changed    # ESLint + Prettier solo en archivos cambiados respecto a origin/develop
npm run test:api:unit   # unitarios de apps/api sin Docker
npm run mail:preview -w apps/api   # escribe cada plantilla de mail en una carpeta temporal para verla en el navegador
npm run test:web:changed # tests de apps/web afectados por cambios respecto a origin/develop
npm run test:e2e -w apps/web   # Playwright con el Chrome instalado y la API simulada; correlo si tocás el layout o el marcado de una pantalla, pública o con sesión
npm run typecheck       # tipos
npm run format          # formatea con Prettier (el Markdown no: lo cubre .editorconfig)
npm run format:changed  # Prettier solo en archivos cambiados respecto a origin/develop
npm run format:check    # falla si algo no tiene formato
npm run db:generate -- --name <cambio>   # genera la migración desde el esquema (con permiso)
npm run db:check        # verifica que el esquema y las migraciones coincidan
npm run db:migrate      # aplica migraciones (con permiso)
npm run db:seed         # recarga los datos de demo (con permiso)
npm run agents:sync     # regenera reglas, skills y agentes de cada herramienta desde .agents/
node --test "scripts/**/*.test.mjs"   # tests del guardia y del sync
```
Verificación en tres niveles (estrictamente acotada al alcance del trabajo):
- **Durante cada fase y al corregir un fallo puntual:** ejecutá únicamente `npm run lint:changed`, `npm run typecheck -w <workspace>` del workspace editado y los **archivos de test puntuales afectados** (por ejemplo `npx vitest run --project unit <archivo>` o `--project integration <archivo>` en `apps/api`, `npm run test:web:changed` en `apps/web`, o `node --test <archivo>` en `@cartio/shared`).
- **Antes de abrir un PR:** verificá **solo los archivos y workspaces tocados por el ticket**: `npm run lint:changed`, `npm run typecheck -w <workspace>` por cada workspace modificado, `npm run build -w @cartio/shared` si cambió `packages/shared` (y `-w apps/api` o `-w apps/web` solo si ese workspace fue tocado y requiere build), `npm run db:check` si cambió `src/db/schema/` o `drizzle/`, y únicamente los tests unitarios/integración de los módulos tocados (una sola vez al cierre). **Prohibido en tickets:** no corras `npm run lint`, `npm run format:check`, `npm run typecheck` (global), `npm run build` (global) ni `npm test` (global), ni compiles o testees `apps/web` si el ticket no tocó `apps/web` (ni `apps/api` si no tocó `apps/api`). Excepción: `eslint.config.mjs`, `tsconfig.base.json` o `scripts/`.
- **Release (`release/*`) y CI:** recién en `release/*` (y en GitHub Actions) se corre la validación completa del monorepo (`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`, `npm test`).
Si un comando todavía no existe, el proyecto está en armado: revisá el plan activo en docs/plans/.

## Estructura
- `apps/api/` — API REST (Express 5, Drizzle). `apps/web/` — PWA (Next.js App Router, solo frontend: los datos salen de la API; ADR 0013). `packages/shared/` — esquemas Zod y tipos compartidos.
- Documentación en `docs/`; decisiones técnicas en `docs/adr/`; librerías y versiones en `docs/stack.md`.

## Arquitectura de la API: capas por módulo
Cada módulo vive en `apps/api/src/modules/<module>/`: `auth`, `merchants`, `menu`, `stamps`, `redemptions`, `reviews`, `assistant`, `admin`, `home`. Cada uno con estos archivos (`home` junta datos de otros módulos y no tiene repositorio):
1. `<module>.routes.ts` — método, ruta, política de permisos y esquema Zod. Sin lógica.
2. `<module>.controller.ts` — traduce HTTP ↔ servicio. Sin acceso a la base.
3. `<module>.service.ts` — reglas de negocio y transacciones. No conoce `req` ni `res`.
4. `<module>.repository.ts` — único lugar que usa Drizzle.

Las dependencias van solo hacia abajo. Un módulo usa a otro por su servicio, nunca por su repositorio.
Detalle: docs/sad.md

## Dónde está cada cosa
- Esquema de la base: apps/api/src/db/schema/ · Migraciones: apps/api/drizzle/
- Reglas de negocio (con ID): docs/business_rules.md
- Roles y matriz de permisos: docs/roles.md
- Modelo de datos y diccionario: docs/data_model.md
- Contrato de la API: OpenAPI generado desde Zod, en `/api/docs` con la API corriendo
- Sistema de diseño (colores, tipografías, componentes): docs/design.md
- Pantallas y flujos de la web, tablero por tablero (manda el artefacto de diseño): docs/screens.md
- Glosario (español ↔ inglés): GLOSSARY.md

## Reglas inviolables
- Un sello solo se suma con una visita validada por el servidor (RN-01); el celular nunca suma sellos.
- Una visita por día por cliente y comercio, con el día de Argentina (RN-02, RN-40).
- Los tokens de los QR son de un solo uso y vencen a los 60 s (RN-03).
- Toda reseña exige una visita verificada; una reseña por visita (RN-10, RN-11).
- La IA solo responde con comercios, platos y reseñas del sistema; nunca inventa (RN-30).
- Lo que no está permitido explícitamente en una ruta, se niega (docs/roles.md).

## Idiomas (ADR 0009)
**Lo que ejecuta la máquina va en inglés; lo que lee una persona va en español rioplatense, con voseo.**

| En inglés internacional neutro | En español rioplatense |
|---|---|
| Identificadores (variables, funciones, tipos, clases), archivos y carpetas, scripts | Textos de la interfaz y mensajes de error para el usuario |
| Tablas, columnas, valores de enums y constraints de la base | Comentarios en el código |
| Rutas de la API, variables de entorno, códigos de error, nombres de eventos de log | Documentación, ADR, planes, specs, issues y PRs |
| Tipos de commit (`feat`, `fix`) y palabras de GitHub (`Closes #42`) | Scope y descripción de los commits, nombres de las ramas |
| Nombres de skills y agentes | Títulos de los tests (`it("rn02 rechaza la segunda visita del día")`) |

- El nombre en inglés de cada término del dominio sale de [GLOSSARY.md](GLOSSARY.md): `Comercio` es `Merchant`, `Sello` es `Stamp`, `Canje` es `Redemption`. Un sinónimo que el glosario marca como "evitar" no se usa.
- snake_case en la base, camelCase en TypeScript, PascalCase en tipos y componentes, kebab-case en archivos.

## Convenciones
- TypeScript estricto, sin `any`. ESM (`"type": "module"`).
- Validación con Zod en toda entrada; errores en formato RFC 9457 (`application/problem+json`).
- Consultas siempre parametrizadas; nunca `sql.raw` con datos del usuario.
- Cada función de servicio nueva lleva su test; los tests de reglas citan el ID (`rn02 rechaza la segunda visita del día`).
- Si un cambio modifica una regla, un rol o la arquitectura, actualizá el documento de `docs/` en el mismo cambio.

## Flujo de trabajo (Gitflow, ADR 0010)
- **Spec → tickets:** un spec es un issue padre con la etiqueta `spec`; sus tickets son sub-issues, con sus dependencias.
- **Un ticket = un issue = una rama = un plan = un PR.**
  - Rama desde `develop`: `<tipo>/<n°-issue>-<descripción-en-español>`, por ejemplo `feat/42-escaneo-qr-local`.
  - Plan en `docs/plans/<n°-issue>-<slug-en-inglés>.md`, por ejemplo `docs/plans/42-scan-merchant-qr.md`.
  - PR hacia `develop`, que se mergea con squash.
- `main` solo recibe `release/vX.Y.Z` y `hotfix/vX.Y.Z`. Nunca hagas push directo a `main` ni a `develop`.
- **Releases y hotfixes:** merge commit a `main`, tag `vX.Y.Z` sobre ese merge (después del merge) y PR **de `main` a `develop`** con merge commit, nunca desde la rama de release.
- **Commits:** Conventional Commits con el tipo en inglés y el scope y la descripción en español, con el scope tomado del glosario: `feat(sellos): agrega el escaneo del QR del comercio`. Footer con `Closes #42` y `Refs: RN-02`.
- Detalle en CONTRIBUTING.md y en la skill `git-workflow-engineering`.

## Límites
No hagas sin la confirmación del usuario, pedida cada vez:
- `git commit`, `git push`, abrir o mergear un PR, o reescribir historia.
- Crear, modificar o aplicar migraciones (`apps/api/drizzle/`), correr el seed o cualquier operación sobre una base. Antes de pedir permiso, explicá qué hace la operación, a qué base apunta, si se puede revertir y el comando exacto.
- Borrar archivos o datos.
- Tocar `.env`, la configuración de CI, de despliegue, de Docker o de los agentes.
- Agregar o actualizar dependencias (política de versiones en CONTRIBUTING.md; lista en docs/stack.md).

Nunca, ni con permiso: `drizzle-kit push`, `docker compose down -v` ni un push a `main` o `develop`. Si hace falta, lo hace el usuario.

Estos límites los impone el guardia `scripts/agent-guard/` en Claude Code, Antigravity, Codex, Cursor y OpenCode. En Codex y Cursor, commit, push y PR los hace una persona. Si el guardia bloquea o pide confirmación, no lo esquives (otro comando, `bash -c`, un script): explicá qué querés hacer y por qué.

Antes de abrir un PR, corré `/evaluate` (seis agentes de evaluación de solo lectura) y resolvé o justificá lo que reporte.

## Si algo no está claro
Si el pedido, el plan o las reglas se contradicen, o falta información, detenete y preguntá antes de escribir código. No supongas.

## Trabajo con planes
Si hay un plan activo en docs/plans/, ejecutá solo la fase indicada y detenete al terminarla para que se revise.
