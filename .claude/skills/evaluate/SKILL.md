---
name: evaluate
description: Evaluación de un cambio de Cartio antes del PR — corre en paralelo los seis agentes de solo lectura (business-rules-auditor, architecture-reviewer, test-auditor, security-reviewer, spec-checker, docs-sync-checker) sobre el diff de la rama contra develop y arma un informe con veredicto. Se usa con /evaluate.
disable-model-invocation: true
---

# Evaluar un cambio antes del PR

Mandan `AGENTS.md`, `CONTRIBUTING.md` (flujo de trabajo) y el plan del ticket en `docs/plans/`. Esta skill **no modifica nada**: junta lo que reportan los agentes y te deja decidir.

## 1. Preparar
1. `git status` y `git rev-parse --abbrev-ref HEAD`. La rama tiene que ser de un ticket (`<type>/<n°>-<descripción>`), una `release/*` o un `hotfix/*`.
2. **Base:** `develop` para los tickets y `main` para `release/*` y `hotfix/*`. Si el usuario dio otra base, se usa esa.
3. **Diff:** `git diff <base>...HEAD --stat`, más los cambios sin commitear si los hay. Si el diff está vacío, avisá y terminá.
4. **Número del issue:** sale de la rama (`feat/42-…` → 42). El plan es `docs/plans/42-*.md`.

## 2. Lanzar los seis agentes en paralelo
Lanzalos todos en un mismo turno, con la base, el número de issue y la ruta del plan como contexto. Cada uno ya sabe qué revisar y en qué formato responder.

| Agente | Revisa |
|---|---|
| `business-rules-auditor` | RN de `docs/business_rules.md`, reglas inviolables y sus tests |
| `architecture-reviewer` | Capas, monorepo, calidad del código, idiomas y glosario |
| `test-auditor` | Cobertura de la lógica nueva, casos borde y tests frágiles |
| `security-reviewer` | Permisos, autorización por objeto, secretos, sesiones y abuso |
| `spec-checker` | Criterios de aceptación del issue y alcance |
| `docs-sync-checker` | Docs, ADR, glosario, stack, CHANGELOG, `.env.example` y sync |

Si la herramienta no puede lanzar subagentes en paralelo, corrélos uno por uno con el mismo contexto. Si alguno falla o no responde, anotalo en el informe: nunca lo des por "OK".

## 3. Informe
Respondé en español con esta forma:

```markdown
# Evaluación de <rama> contra <base>
Issue: #<n°> · Plan: docs/plans/<archivo> · Archivos cambiados: <n>

**Veredicto: Listo para PR | Faltan N cosas | Bloquea el PR**

## Bloquea el PR (severidad alta)
| Agente | Archivo:línea | Problema | Sugerencia |

## Resolver antes del PR (media)
| … |

## Mejoras opcionales (baja)
| … |

## Agentes sin hallazgos
business-rules-auditor, …
```

- **Bloquea el PR:** hay al menos un hallazgo de severidad alta.
- **Faltan N cosas:** no hay hallazgos altos, pero sí medios; N es la cantidad.
- **Listo para PR:** solo hay hallazgos bajos, o ninguno.
- Si dos agentes reportan lo mismo, va una sola fila con los dos nombres.
- No arregles nada en este paso. Al final, ofrecé corregir los hallazgos en orden de severidad, pidiendo confirmación.

## 4. Después
- Con el veredicto "Listo para PR", el siguiente paso es el commit y el PR, que hace el usuario o se hacen con su confirmación (skill `git-workflow-engineering`).
- Si el usuario decide no corregir un hallazgo medio, queda escrito en el cuerpo del PR, en la sección "Cómo probarlo" o en una nota.
