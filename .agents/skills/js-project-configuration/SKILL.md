---
name: js-project-configuration
description: Configuración reproducible y supply chain endurecida del monorepo npm de Cartio — Node 26 LTS fijado (.nvmrc, engines), npm workspaces, .npmrc (engine-strict, save-exact, min-release-age, allowScripts), package-lock como contrato con npm ci y lockfile-lint, dónde va cada dependencia (dependencies, devDependencies, -w apps/api), variables de entorno validadas con Zod y NEXT_PUBLIC_* público, scripts del repo, CI en GitHub Actions, Dependabot con cooldown, build y arranque en Render. Usala siempre que toques package.json, .npmrc, .nvmrc, tsconfig, .env.example, scripts de npm, workflows de CI, Dependabot o el despliegue, o cuando haya que agregar, actualizar o auditar una dependencia.
---

# Configuración del proyecto (npm + Node 26)

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `CONTRIBUTING.md` o `docs/adr/`, mandan esos.

**Principio rector:** un clon limpio más `npm ci` produce el mismo árbol, el mismo build y el mismo artefacto en la laptop, en el CI y en Render.

**Prioridades:** reproducibilidad → seguridad de la supply chain → correctitud → simplicidad → velocidad.

## 0. Límites de este repo (leé antes de tocar nada)
AGENTS.md pide confirmación antes de:
- agregar o actualizar dependencias;
- tocar `.env`, la configuración de CI o la de despliegue.

Esta skill te dice **qué proponer y por qué**. Para aplicar un cambio en esos archivos, mostrá el diff y esperá el OK. Los hooks del repo además bloquean editar `.env` y `package-lock.json` a mano.

## 1. Lo que ya está fijado
| Tema | Estado en Cartio |
|---|---|
| Runtime | Node 26 LTS (`.nvmrc` = `26`; `engines.node: "26.x"`; `engine-strict=true`) |
| Gestor | npm con workspaces (`apps/*`, `packages/*`), un solo `package-lock.json` en la raíz |
| Versiones | `save-exact=true`: sin `^` ni `~`. Solo etiqueta `latest` estable, con unos meses publicada; nunca `beta`, `rc` ni `next` |
| Instalación en CI y Render | `npm ci`, nunca `npm install` |
| Módulos | ESM (`"type": "module"`) |
| Actualizaciones | Dependabot semanal, agrupado en desarrollo y producción, con cooldown de 30 días (90 para mayores) |
| Supply chain | `.npmrc` con `allow-git=none`, `allow-remote=none`, `strict-allow-scripts` y `min-release-age=3`; `allowScripts` por versión en la raíz. Detalle en `docs/stack.md` › Instalación |
| Despliegue | Web en Vercel, API en Render (ADR 0005) |

## 2. Reglas duras
- Un solo lockfile, versionado y nunca editado a mano. Si cambia, el diff se revisa como código.
- CI y builds instalan congelado (`npm ci`).
- Cada paquete se instala en el workspace que lo usa: `npm i jose -w apps/api`. Las herramientas comunes (typescript, eslint, prettier) van en la raíz.
- Antes de agregar una dependencia, comprobá si la plataforma ya lo resuelve: `fetch`, `crypto.randomUUID`, `structuredClone`, `Intl`, `util.parseArgs`, `--env-file`, `Temporal`.
- Sin dependencias Git, URL o tarball: `.npmrc` las rechaza con `allow-git=none` y `allow-remote=none`, porque npm 11 las permite por defecto. No las habilites.
- Install scripts solo por allowlist (`allowScripts`) y cooldown de versiones nuevas (`min-release-age`). Ver [references/npm-and-supply-chain.md](references/npm-and-supply-chain.md).
- Variables de entorno validadas con Zod al arrancar. Los secretos nunca van al repo, a los logs ni al bundle. Todo `NEXT_PUBLIC_*` es público; `API_ORIGIN` y `PROXY_SECRET` de la web son solo de servidor.
- `npm audit` es una señal. Nunca `npm audit fix --force` automático.

## 3. Taxonomía de dependencias
| Campo | Contiene | Error típico |
|---|---|---|
| `dependencies` | Lo que se importa en runtime (`express`, `zod`, `drizzle-orm`, `pino`, `jose`, `argon2`) | Poner `zod` en dev "porque solo valida" |
| `devDependencies` | Build, tipos, lint, test (`typescript`, `vitest`, `supertest`, `@types/*`, `drizzle-kit`) | Meter el toolchain en el runtime de producción |
| `peerDependencies` | Lo que provee quien consume el paquete | Usarlo en una app |

`packages/shared` lleva `zod` en `dependencies`: lo consumen la API y la web.

## 4. Checklist para agregar una dependencia
1. ¿La plataforma ya lo resuelve?
2. ¿Cuántas transitivas suma? (`npm i x -w apps/api --dry-run`)
3. ¿Tiene install scripts? Si los tiene, hay que aprobarlos.
4. ¿Mantenimiento, provenance e historial de seguridad razonables? ¿Hay `deprecated`?
5. ¿Impacta el bundle de la web, el arranque en frío de Render o la memoria (el plan gratuito es chico)?
6. ¿Es gratuita y sin servicio pago detrás? (proyecto de curso)
7. Proponela con esas respuestas y esperá confirmación.

## 5. Referencias
| Archivo | Cuándo |
|---|---|
| [references/npm-and-supply-chain.md](references/npm-and-supply-chain.md) | `.npmrc`, `allowScripts`, cooldown, lockfile-lint, overrides, audit, Dependabot |
| [references/environment-ci-and-deploy.md](references/environment-ci-and-deploy.md) | `.env.example`, validación con Zod, `NEXT_PUBLIC_*`, scripts del repo, CI de GitHub Actions, Render, antipatrones y Definition of Done |

Skills relacionadas: `typescript-engineering` (tsconfig y ESLint), `node-backend-engineering` (ciclo de vida del proceso).
