# Contrato y semántica HTTP

## Flujo
```
schemas Zod de request y response (packages/shared, ADR 0011)
  → registro en el OpenAPI (route, códigos, ejemplos)
  → implementación
  → tests contra el contrato
  → la web usa los mismos esquemas para tipar la llamada
```
- Code-first: el documento se genera desde Zod. Si el repo versiona el JSON generado, un cambio en el contrato aparece en el diff del PR.
- El OpenAPI documenta, por operación: `operationId`, esquemas con `additionalProperties: false` (sale de `strictObject`), seguridad, paginación, **todos** los errores, ejemplos y deprecaciones.
- Gates opcionales en CI: Spectral (lint), oasdiff (cambios rupturistas contra `main`) y Schemathesis (fuzzing contra la API levantada). Son dependencias o CI nuevos: proponelos, no los agregues sin confirmación.

## Convenciones
- Rutas en español, en plural, en minúsculas y kebab-case, con jerarquía corta: `/api/v1/merchants/{merchantId}/menuItems`.
- Acciones de dominio como subrecurso o comando documentado: `POST /api/v1/redemptions/{id}/entrega`, no `POST /deliverRedemption`.
- JSON en camelCase (TS) y snake_case solo en la base (AGENTS.md).
- IDs opacos (UUID). Fechas en RFC 3339 en UTC. El "día de negocio" (RN-02, RN-40) se calcula en el servidor con `BUSINESS_TZ`, nunca en el cliente.
- Precios en enteros (centavos) o string decimal, nunca float.
- Recurso único sin envoltorio. Colecciones: `{ "data": [...], "next": "<cursor>" | null }`.
- Los enums se documentan como extensibles: la web tiene que tolerar valores nuevos sin romperse.

## Métodos
| Método | Semántica | Uso en Cartio |
|---|---|---|
| GET | Seguro, cacheable | Menús, comercios, reseñas, cartón |
| POST | Crea o ejecuta un comando; no es idempotente salvo que tenga clave o restricción | Visita (con token QR), reseña, canje |
| PATCH | Modificación parcial | Datos del comercio, plato |
| PUT | Reemplazo completo, idempotente | Poco frecuente |
| DELETE | Idempotente: el segundo DELETE responde 204 o 404 según el contrato, siempre igual | Plato, imagen |

Nunca hay mutaciones con GET.

## Problem Details
```json
{
  "type": "about:blank",
  "title": "Ya hay una reseña para esta visita",
  "status": 409,
  "code": "CONFLICT",
  "instance": "/api/v1/reviews",
  "requestId": "0b6c…"
}
```
- `code` es la API para las máquinas: estable y documentado. `title` es para humanos y puede cambiar.
- Si la web necesita distinguir conflictos (por ejemplo, RN-02 frente a RN-03), agregá una extensión estable (`"regla": "RN-02"`) en lugar de parsear el `title`.
- Para validación, `errors: [{ field, message }]`.
- Lo arma el middleware único (`express-backend-engineering`). Ningún controlador responde errores a mano.

## Compatibilidad y deprecación
- **Compatible:** agregar campos opcionales en respuestas, endpoints nuevos o parámetros opcionales.
- **Rupturista:** quitar o renombrar campos, cambiar tipos o semántica, volver obligatorio algo opcional, cambiar los códigos esperados o las reglas de permisos.
- Como hoy el único consumidor es la PWA propia y se despliegan juntas, un cambio rupturista se coordina en el mismo PR (API + `shared` + web). `/v2` solo si aparece un consumidor que no se despliega con la API.
- Si hay que retirar algo con aviso: headers `Deprecation` (RFC 9745), `Sunset` (RFC 8594) y `Link rel="deprecation"`.
