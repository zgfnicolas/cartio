# npm y supply chain

## .npmrc
El de Cartio hoy tiene `engine-strict=true` y `save-exact=true`. Este es el endurecimiento recomendado para npm 12. Es un cambio de configuración: proponelo, no lo apliques sin confirmación.

```ini
# .npmrc (proyecto) — versionado y sin tokens
save-exact=true              # versiones directas exactas
engine-strict=true           # engines incompatible = error
strict-allow-scripts=true    # un install script no revisado = error (en local y en CI)
min-release-age=3            # días: una versión publicada hace menos de 3 días no se resuelve
fund=false
# allow-git=none y allow-remote=none ya son el default en npm 12: no los habilites
```

`strict-peer-deps=true` también es deseable, pero puede romper la instalación actual. Probalo en una rama antes.

## Install scripts por allowlist
```jsonc
// package.json de la raíz — la genera npm, no se escribe a mano
"allowScripts": {
  "argon2@<versión>": true,   // binario nativo: necesita su build
  "esbuild@<versión>": true
}
```
```bash
npm install                                  # npm avisa qué scripts quedaron pendientes
npm approve-scripts --allow-scripts-pending  # solo lectura: qué se bloquearía
npm approve-scripts argon2 esbuild           # aprobar después de revisar qué ejecutan
npm deny-scripts <paquete>                   # registrar una denegación
```
- `approve-scripts` no entiende de workspaces: revisá la raíz y cada workspace.
- Aprobá versión por versión. Aprobar por nombre (`--no-allow-scripts-pin`) solo para paquetes de mucha confianza que publican seguido.
- `--ignore-scripts` global no es una política: rompe binarios nativos legítimos como `argon2`.

## Cooldown y excepciones
`min-release-age=3` frena versiones maliciosas recién publicadas (robo de cuenta, worms). Excepción puntual para un fix de seguridad urgente, documentada en el PR:
```bash
npm install <paquete>@<versión> -w apps/api --min-release-age=0
```
El cooldown de Dependabot tiene que ser igual o mayor que el de npm. Si no, abre PRs que la instalación va a rechazar:
```yaml
# .github/dependabot.yml — agregar en el bloque npm existente
    cooldown:
      default-days: 3
      semver-major-days: 14
```

## Capas de la supply chain
| Capa | Control | Qué evita |
|---|---|---|
| Resolución | `min-release-age` + cooldown de Dependabot | Versiones maliciosas recién publicadas |
| Fuentes | Git, URL y tarball bloqueados | Código que no viene del registry |
| Instalación | `allowScripts` + `strict-allow-scripts` | Payloads en `preinstall`/`postinstall` |
| Lockfile | `npm ci` + `lockfile-lint` + revisión de diffs | Árboles alterados, hosts inesperados, integrity faltante |
| Integridad | `npm audit signatures` | Tarballs alterados |
| Vulnerabilidades | `npm audit --omit=dev --audit-level=high` | Advisories conocidos (no detecta malware nuevo) |
| Superficie | Pocas dependencias | Paquetes innecesarios |

```jsonc
// script sugerido (lockfile-lint es una devDependency nueva: requiere confirmación)
"lint:lockfile": "lockfile-lint --path package-lock.json --type npm --allowed-hosts npm --validate-https --validate-integrity"
```

## Overrides
Solo para parchear una transitiva vulnerable o unificar versiones. Como el JSON no admite comentarios, cada override se documenta en `docs/dependency-overrides.md` con esta tabla: paquete | versión | motivo o CVE | fecha | dueño | condición de salida. Se revisan una vez por mes y se borra el que ya no tenga motivo.

## Calendario de Node
| Línea | Estado (nov. 2026) | Uso |
|---|---|---|
| 26.x | Active LTS (EOL 30/04/2029) | La de Cartio |
| 24.x | Maintenance LTS (EOL 30/04/2028) | Solo si una dependencia lo exige |
| ≤ 22 | Maintenance corto o EOL | No usar |

Desde Node 27 sale una major por año (abril) y pasa a LTS en octubre.
