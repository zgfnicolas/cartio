# CI y seguridad de los workflows

El esqueleto base del job está en `js-project-configuration` (`references/entorno-ci-y-despliegue.md`); esta versión suma el check agregador y el lint de workflows. Ninguno de los dos se aplica sin confirmación.

## Workflow de referencia
```yaml
# .github/workflows/ci.yml
name: ci
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  verificar:
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@<sha> # vX.Y.Z
        with:
          persist-credentials: false
      - uses: actions/setup-node@<sha> # vX.Y.Z
        with:
          node-version-file: .nvmrc
          cache: npm
      - run: npm ci
      - run: npm audit signatures
      - run: npm run agents:check
      - run: npm run typecheck
      - run: npm run lint
      - run: npm test
      - run: npm run build

  workflows:
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@<sha> # vX.Y.Z
        with:
          persist-credentials: false
      # actionlint y zizmor: elegí la forma de instalarlos (acción fijada por SHA o binario con versión fija)
      - run: actionlint
      - run: zizmor .github/workflows

  ci-ok:
    if: always()
    needs: [verificar, workflows]
    runs-on: ubuntu-24.04
    timeout-minutes: 2
    steps:
      - env:
          RESULTADOS: ${{ join(needs.*.result, ' ') }}
        run: |
          for r in $RESULTADOS; do
            case "$r" in success|skipped) ;; *) echo "falló: $r"; exit 1 ;; esac
          done
```

### Por qué así
- **`ci-ok` es el único check requerido** en la protección de `main`. Si mañana se separa un job o se filtra por rutas, la regla de protección no cambia y nunca queda un check "pendiente" para siempre. Con un solo job, alcanza con requerir ese job.
- **`cancel-in-progress` solo en PRs:** un push nuevo al PR cancela la ejecución vieja; en `main` cada commit se verifica completo.
- **`npm ci` y `.nvmrc`:** el mismo árbol y la misma versión de Node que en local y en Render.
- **Testcontainers:** los runners `ubuntu-*` de GitHub traen Docker, así que los tests de integración construyen `docker/db` y levantan PostgreSQL con PostGIS y pgvector. Si construir la imagen en cada corrida se vuelve lento, se puede cachear la imagen. Medilo antes.
- **`timeout-minutes`:** el default de 6 horas esconde los cuelgues y gasta minutos del plan gratuito.
- **`actionlint` y `zizmor`** revisan la sintaxis y los problemas de seguridad de los workflows. Sumarlos es agregar herramientas: proponelo.

## Seguridad de los workflows
| Riesgo | Regla en Cartio |
|---|---|
| Token con permisos amplios | `permissions: contents: read` arriba de todo. En la configuración del repo, el `GITHUB_TOKEN` es de solo lectura por defecto y Actions no puede aprobar PRs |
| Acción que se retaguea | SHA completo y un comentario `# vX.Y.Z`. El ecosistema `github-actions` de `dependabot.yml` propone las actualizaciones. Si el repo lo permite, activá "Require actions to be pinned to a full-length commit SHA" |
| Acción fijada que baja código sin fijar | Revisá qué hace antes de incorporarla (`curl \| bash`, imágenes `:latest`). Preferí acciones oficiales o verificadas |
| Token persistido en `.git/config` | `persist-credentials: false` en cada checkout |
| Inyección de comandos | Títulos, cuerpos, nombres de rama, mensajes de commit e inputs van por `env:` y se usan como `"$VARIABLE"` |
| PRs de forks | Con `pull_request` corren sin secretos y con un token de lectura. No se usa `pull_request_target`, ni `workflow_run` que ejecute artefactos de un PR. Pedí aprobación para los workflows de contribuidores externos |
| Secretos | El CI no necesita ninguno para verificar. Si alguna vez hace falta uno, va en un environment, nunca impreso, y con `::add-mask::` si se deriva |
| Caché | Solo la de descargas de npm (`cache: npm`), con la clave del lockfile. Nunca `node_modules` ni secretos |

Ejemplo de inyección:
```yaml
# ✗ un título de PR malicioso ejecuta comandos
- run: echo "Título: ${{ github.event.pull_request.title }}"

# ✓ el shell lo trata como dato
- env:
    TITULO: ${{ github.event.pull_request.title }}
  run: echo "Título: $TITULO"
```

## Tests flaky
- Un test que pasa o falla sin cambios en el código se investiga, no se reintenta en silencio. En Cartio, los sospechosos de siempre son el reloj (usá el reloj controlado de los servicios), el día de Argentina (RN-40) y la concurrencia (RN-03, RN-09).
- Cuarentena solo con un issue, un responsable y una fecha, y sin dejar sin cobertura una regla RN.
- Un reintento automático solo vale para un error de infraestructura identificado (por ejemplo, la descarga de la imagen base).

## Protección de `main` y CODEOWNERS
- Regla o ruleset sobre `main`: PR obligatorio, al menos una aprobación, `ci-ok` requerido, sin force push ni borrado. Las aprobaciones viejas se descartan cuando llega un push nuevo.
- `.github/CODEOWNERS` con responsables para `.github/`, `apps/api/drizzle/`, `apps/api/src/db/`, `package-lock.json` y `docker/`. Con 4 personas, el responsable puede ser la misma persona de back que arma la Fase 6. Crear el archivo es tocar la configuración del repo: proponelo.
- El template de PR (`.github/pull_request_template.md`) ya existe; el CI no lo reemplaza.
