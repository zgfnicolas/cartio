---
name: new-endpoint
description: Pasos para crear un endpoint REST nuevo en la API de Cartio. Usar cuando haya que agregar una ruta a un módulo de apps/api.
---

# Crear un endpoint

1. **Contrato.** Esquemas Zod de entrada y salida en `packages/shared` (si los usa la web) o en `<module>.schemas.ts`, registrados en el OpenAPI con su ruta, códigos de respuesta y ejemplo.
2. **Permisos.** Buscá la acción en docs/roles.md y elegí la política: `requireAuth`, `requireRole('admin')` o `requireMembership(['owner', 'staff'])`. Si la acción no está en la matriz, detenete y preguntá.
3. **Repositorio.** Las consultas nuevas en `<module>.repository.ts`, recibiendo `tx` si participan de una transacción.
4. **Servicio.** La lógica en `<module>.service.ts`, con las reglas de docs/business_rules.md citadas por ID. Lanzá errores de dominio, no respuestas HTTP.
5. **Test del servicio.** Con repositorio falso y reloj controlado; un caso por regla de negocio (`rn02 rechaza la segunda visita del día`).
6. **Controlador y ruta.** El controlador toma los datos validados, llama al servicio y responde con el código correcto; la ruta declara método, path, política y esquema.
7. **Test de integración.** Con Supertest contra la base de test: el caso feliz, un 401 sin sesión, un 403 o 404 con otro usuario o comercio, y un 400 de validación.
8. **Cierre.** `npm test`, `npm run lint` y `npm run typecheck` en verde; si cambió una regla o un rol, actualizá docs/; agregá la entrada en CHANGELOG.md (Sin publicar).
