# npm y supply chain

## .npmrc
Este es el `.npmrc` de Cartio desde #113. Está versionado y no lleva tokens. Cambiarlo es un cambio de configuración: proponelo, no lo apliques sin confirmación.

```ini
engine-strict=true
save-exact=true
# Supply chain: npm 11.20 trae estos permisos abiertos por defecto
allow-git=none
allow-remote=none
strict-allow-scripts=true
min-release-age=3
fund=false
```

| Clave | Qué hace |
|---|---|
| `save-exact` | Versiones directas exactas |
| `engine-strict` | Un `engines` incompatible es un error |
| `allow-git=none`, `allow-remote=none` | Rechaza dependencias de Git o por URL (`EALLOWGIT`). **En npm 11 el default es `all`**: se declaran siempre, aunque una versión futura las cierre por defecto |
| `strict-allow-scripts` | Un install script no revisado es un error, en local y en CI. Sin esta clave, npm 11 lo ejecuta igual y solo avisa |
| `min-release-age` | En días: una versión publicada hace menos de 3 días no se resuelve. No afecta a `npm ci`, que instala lo que dice el lock |

- Los comentarios van en su propia línea: no pongas `# ...` al final de una clave.
- `strict-peer-deps=true` también es deseable, pero puede romper la instalación actual. Probalo en una rama antes.

## Install scripts por allowlist
```jsonc
// package.json de la raíz — lo genera npm, no se escribe a mano
"allowScripts": {
  "argon2@0.45.2": true,     // binario nativo del hash
  "esbuild@0.25.12": true,   // las tres versiones vienen de drizzle-kit y tsx
  "esbuild@0.28.2": true,
  "esbuild@0.18.20": true
}
```
```bash
npm install-scripts ls                        # qué scripts no están revisados
npm install-scripts approve <paquete> [...]   # aprobar después de revisar qué ejecutan (fija la versión)
npm install-scripts deny <paquete>            # registrar una denegación
npm install-scripts prune                     # limpiar entradas de versiones que ya no están en el árbol
```
- **`npm install-scripts approve --dry-run` escribe `package.json` igual** (npm 11.20): no lo uses para previsualizar; revisá con `git diff` después.
- El comando no entiende de workspaces (lo dice su documentación). En Cartio las dependencias se instalan en el `node_modules` de la raíz, así que alcanza con aprobar en el `package.json` de la raíz: `argon2` está en `apps/api` y quedó cubierto así (#113). Si un paquete con scripts queda dentro del `node_modules` de un workspace, revisá ese workspace también.
- Aprobá versión por versión (es el default). Aprobar por nombre (`--no-allow-scripts-pin`) solo para paquetes de mucha confianza que publican seguido.
- Un PR de Dependabot que sube un paquete con install scripts falla en la instalación hasta que alguien aprueba la versión nueva en el mismo PR. Es intencional.
- `--ignore-scripts` global no es una política: rompe binarios nativos legítimos como `argon2`.

## Cooldown y excepciones
`min-release-age=3` frena versiones maliciosas recién publicadas (robo de cuenta, worms). Excepción puntual para un fix de seguridad urgente, documentada en el PR:
```bash
npm install <paquete>@<versión> -w apps/api --min-release-age=0
```
El cooldown de Dependabot tiene que ser igual o mayor que el de npm. Si no, abre PRs que la instalación va a rechazar. El de Cartio aplica la regla de CONTRIBUTING.md ("publicada hace al menos un mes"):
```yaml
# .github/dependabot.yml, bloque npm
    cooldown:
      default-days: 30
      semver-major-days: 90
```
El cooldown no frena las actualizaciones de seguridad, pero esas solo existen si el repo tiene activadas *Dependabot alerts* y *Dependabot security updates* (Settings › Code security). Comprobalo con `gh api repos/<owner>/<repo>/automated-security-fixes`.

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
