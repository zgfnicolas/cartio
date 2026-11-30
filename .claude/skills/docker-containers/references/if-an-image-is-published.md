# Si algún día la API se publica como imagen

Hoy Render construye y corre la API sin Docker (ADR 0005). Pasarla a una imagen es un cambio de despliegue: requiere confirmación y, si cambia la arquitectura, un ADR. Si se decide, esta es la base.

## Dockerfile multi-stage (Node 26, npm workspaces)
```dockerfile
# syntax=docker/dockerfile:1
# Fijar por digest cuando se adopte
FROM node:26-bookworm-slim AS base
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,target=/root/.npm npm ci
COPY apps/api apps/api
COPY packages/shared packages/shared
RUN npm run build -w apps/api && npm prune --omit=dev

FROM base AS runtime
# Solo en runtime: si va en base, npm ci omite las devDependencies del build
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/packages/shared ./packages/shared
COPY package.json ./
# El código queda de root: el proceso no puede reescribirse
USER node
EXPOSE 3000
# Forma exec: node es PID 1 y recibe SIGTERM
CMD ["node", "apps/api/dist/server.js"]
```
Docker solo toma `#` como comentario al principio de la línea: un comentario al final de una instrucción rompe el `ENV` o el `CMD`.
Ajustá las rutas al layout real del build de `apps/api` antes de usarlo.

- **`.dockerignore` como allowlist:** `*` y después `!package.json`, `!package-lock.json`, `!.npmrc`, `!apps/api/`, `!packages/shared/`. Nada de `.git`, `.env`, `node_modules` ni `coverage` en el contexto.
- **Modelo de embeddings (ADR 0006):** decidir si se descarga en el build (imagen más grande, arranque más rápido) o en el primer arranque (imagen chica, primer request lento). Que no se descargue en cada request.
- **Healthcheck:** un script de la propia app que pega a `/api/health`, no `curl`.

## Runtime endurecido
- Usuario no root, sistema de archivos de solo lectura con un `tmpfs` para `/tmp`, `cap_drop: [ALL]`, `no-new-privileges`, init para las señales (`--init` o tini).
- Límite de memoria y `--max-old-space-size` en torno al 75 % (el modelo de embeddings ocupa una parte).
- Apagado ordenado ante `SIGTERM` (`node-backend-engineering`), con un período de gracia mayor que el drenaje.
- Logs JSON a stdout; ningún secreto en `ENV`, `ARG`, capas ni historial (`docker history`). Las claves, inyectadas por la plataforma.

## Pipeline (si se adopta)
build en CI → escaneo de vulnerabilidades (Trivy u otro) con política de bloqueo → SBOM y provenance → push al registry → despliegue por digest. Nunca un build en el servidor de producción ni imágenes distintas por entorno. Todo esto suma CI y servicios: proponerlo con su costo (tiene que ser cero).

## Antipatrones
Ejecutar como root · secretos en `ENV`/`ARG` · sin `.dockerignore` (con `.git` y `.env` adentro) · `COPY . .` antes de instalar las dependencias · `NODE_ENV=production` antes del build · `npm start` como PID 1 · imagen base sin fijar · `latest` como identidad del despliegue · herramientas de desarrollo en el runtime · puertos de la base publicados en todas las interfaces · bind mount del código en producción · tratar el contenedor como una VM (`docker exec` + `apt install`).
