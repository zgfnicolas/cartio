## Qué cambia
Descripción breve.

Closes #

Plan: `docs/plans/<n°>-<slug>.md`

## Tipo de cambio
- [ ] Nueva funcionalidad
- [ ] Corrección de error
- [ ] Refactor
- [ ] Documentación
- [ ] Configuración o dependencias
- [ ] Release o hotfix

## Checklist
- [ ] El PR apunta a `develop` (o a `main` si es `release/*` o `hotfix/*`)
- [ ] El título sigue Conventional Commits: `tipo(scope): descripción` en español
- [ ] `npm run lint:changed` (o `npm run lint`), `npm run typecheck` y los tests del workspace afectado pasan localmente
- [ ] Corrí `/evaluate` y resolví o justifiqué lo que reportó
- [ ] Agregué tests para la lógica nueva (los de reglas de negocio citan el ID)
- [ ] Los identificadores nuevos usan los nombres de GLOSSARY.md, en inglés
- [ ] Actualicé CHANGELOG.md (sección Sin publicar)
- [ ] Actualicé docs/ si cambia una regla, un rol, el modelo de datos o la arquitectura
- [ ] Si cambié `.agents/`, corrí `npm run agents:sync`
- [ ] Las dependencias nuevas siguen la política de CONTRIBUTING.md y están en docs/stack.md
- [ ] No hay credenciales ni datos reales en el código

## Cómo probarlo
Pasos para verificar el cambio (y en qué dispositivo, si toca la cámara o el GPS).
