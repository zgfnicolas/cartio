# Tests, observabilidad, antipatrones y Definition of Done

## Tipos de test
| Tipo | Qué cubre | Herramienta |
|---|---|---|
| Unitario | Reglas de negocio, mappers a DTO, cursores, cálculo del día de negocio | Vitest |
| Integración | Endpoints contra PostgreSQL real: transacciones, restricciones, PostGIS | Vitest + Supertest + Testcontainers |
| Contrato | La respuesta cumple el esquema Zod registrado en el OpenAPI | Vitest (parse de la respuesta con el esquema) |
| Seguridad | BOLA horizontal, BFLA por rol, mass assignment, tokens inválidos o vencidos, límites | Tests negativos desde `docs/roles.md` |
| Concurrencia | Dos validaciones del mismo QR → un solo sello (RN-03); dos PATCH con el mismo ETag → un 412 | `Promise.all` en el test |
| Resiliencia | Proveedor de IA lento, caído o con 429 (por minuto y por día); Storage caído | Desde #323, un modelo simulado de `ai/test` para la IA (devuelve la `APICallError` que se quiera) y un `fetch` falso inyectado para Storage |

```ts
it('rn03 valida el mismo QR una sola vez aunque lleguen dos pedidos a la vez', async () => {
  const { token, qr } = await ctx.customerWithValidQr();
  const [a, b] = await Promise.all([1, 2].map(() =>
    request(ctx.app).post('/api/v1/visits').auth(token, { type: 'bearer' }).send({ token: qr })));
  expect([a.status, b.status].sort()).toEqual([201, 409]);
  expect(await ctx.countStamps(token)).toBe(1); // RN-01
});

it('un empleado de otro comercio no ve las reseñas privadas (404)', async () => { /* BOLA */ });
it('rechaza un body con rol de más (400)', async () => { /* BOPLA */ });
```
Un `200` aislado no prueba idempotencia, aislamiento ni comportamiento bajo concurrencia.

## Observabilidad
- Logs JSON (`pino-http`) con `requestId`, método, ruta **como plantilla** (`/api/v1/merchants/:id`), status, duración, `userId` y el `code` del error.
- Redactar `authorization`, cookies, tokens, contraseñas y emails.
- Cada llamada al proveedor de IA y a Storage registra la latencia, el status y si hubo reintento.
- Si se agregan métricas, nunca IDs ni URLs concretas como etiquetas (alta cardinalidad).

## Antipatrones
Siempre 200 o 500 · verbos en las rutas · GET con efectos · contrato que no coincide con la implementación · enums cerrados para la web · errores con stack o SQL · seguridad solo en la UI · el usuario o el comercio tomados del body · "BOLA no, porque el id es UUID" · esquemas de entrada sin `strictObject` · devolver la fila de la base · `limit` sin máximo · `sort` interpolado en SQL · rate limit solo por IP en el login · `fetch` sin timeout · reintentar un POST sin clave · backoff sin jitter · fallback que abre la autorización · check-then-insert · prometer "exactly once" · `await` secuencial de cosas independientes · `Promise.all` sin límite · cachés sin TTL o compartiendo datos privados · logs con tokens o PII · la IA respondiendo con datos que no están en la base (RN-30).

## Definition of Done
**Contrato**
- Esquemas Zod registrados en el OpenAPI con todos los códigos, incluidos los errores, y ejemplos.
- Los esquemas de request y response están en `packages/shared` y la web compila con ellos (ADR 0011).

**Seguridad**
- Política por ruta según `docs/roles.md`; autorización por objeto en la consulta; DTO de salida explícito.
- Tests negativos de BOLA, BFLA y BOPLA en verde.
- Límites de body y de página, y rate limit en los flujos sensibles.

**Correctitud bajo fallas**
- Las RN críticas garantizadas también por restricciones de la base, con un test de concurrencia.
- ETag/If-Match donde hay ediciones simultáneas.
- Timeouts en cada dependencia, reintentos selectivos con jitter y fallbacks seguros.

**Cierre**
- `npm test`, `npm run lint` y `npm run typecheck` en verde.
- `docs/` actualizado si cambió una regla, un rol o el modelo de datos.
- Entrada en CHANGELOG.md (Sin publicar).
