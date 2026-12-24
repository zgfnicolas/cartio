# Seguridad de la API (OWASP API Top 10:2023 aplicado a Cartio)

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

## API1 — BOLA (autorización por objeto)
Cada lectura y escritura filtra por dueño en la **consulta**, no después de traer la fila:

```ts
// visits.repository.ts
export async function getOwn(tx: Tx, userId: UserId, visitId: string) {
  const [row] = await tx.select().from(visits)
    .where(and(eq(visits.id, visitId), eq(visits.userId, userId)))
    .limit(1);
  return row ?? null; // el servicio lanza NotFoundError si es null
}
```
- Para recursos de un comercio, `requireMembership` verifica la membresía del path, y la consulta además filtra por `merchantId`.
- Que el id sea un UUID no es autorización.

## API3 — BOPLA (autorización por propiedad)
- Entrada: `z.strictObject` rechaza los campos de más (`role`, `merchantId`, `userId`, `verificado`). Un cliente nunca se asigna un rol ni cambia de comercio.
- Salida: un mapper a DTO por recurso. Nunca devuelvas la fila completa: deja afuera hashes, tokens, emails de otros y campos internos.
- Distintas vistas por rol (público, cliente, dueño) son DTOs distintos, no `delete obj.field`.

## API5 — BFLA (autorización por función)
- Cada ruta declara su política según `docs/roles.md`. Lo que no está permitido explícitamente, se niega.
- Las acciones de administración usan `requireRole('admin')`. La UI que oculta un botón no es seguridad.
- Hay un test negativo por cada fila relevante de la matriz de roles (un empleado que intenta borrar el comercio → 403).

## API2 — Autenticación
Ver `identity-sessions-authorization`: JWT verificado con `jose`, algoritmos en allowlist, `iss`, `aud` y `exp`; refresh rotativo y revocación.

## API4 — Consumo de recursos
- `express.json({ limit })` por ruta; las imágenes no pasan por el body JSON.
- `limit` de página con un máximo del servidor:
  ```ts
  /** Límite efectivo: el pedido, acotado al máximo del servidor para que no haya respuestas sin cota (OWASP API4). */
  export const pageLimit = (request: number | undefined, max = 50, fallback = 20) =>
    Math.min(Math.max(request ?? fallback, 1), max);
  ```
- Filtros y ordenamiento por allowlist (`z.enum(['recientes', 'score'])`), nunca interpolados en SQL.
- Búsquedas geográficas (PostGIS): radio máximo acotado.
- Cuotas propias para lo caro: consultas a la IA (constante `ASSISTANT_DAILY_LIMIT` de `assistant-quota.rules.ts`) y generación de embeddings.

## API6 — Flujos de negocio sensibles
Registro, login, recuperación de contraseña, validación de QR, canjes y reseñas: rate limit por cuenta y por IP, más las reglas de negocio en el servidor (RN-01: el celular nunca suma sellos; RN-03: token de un solo uso y 60 s).

## API7 — SSRF
Si alguna vez la API descarga una URL que manda un usuario (por ejemplo, el logo de un comercio por URL): solo `https`, resolver el DNS y bloquear los rangos privados, link-local y de metadata después de resolver, sin seguir redirects, con timeout y tamaño máximo. Preferí siempre que el cliente suba el archivo a Storage.

## API8 — Configuración
- `helmet`, HTTPS (lo termina Render), CORS con allowlist (`WEB_ORIGIN`), sin endpoints de debug en producción.
- `/api/docs` público solo si el contrato no expone nada sensible. Devuelve solo el JSON, sin visor: un script de terceros en el origen de la cookie del refresh podría llamar a `/api/v1/auth/refresh` (docs/stack.md).
- Secretos en variables de entorno de Render, nunca en el repo.

## API9 — Inventario
Toda ruta registrada está en el OpenAPI. Una ruta que no está en el contrato es un bug.

## API10 — Consumo de APIs de terceros
Las respuestas del proveedor de IA (Groq u otro de la cadena) y de Supabase son input no confiable: se validan con Zod, se limita su tamaño y se usan con timeout. En la IA, además, RN-30: el agente solo responde con comercios, platos y reseñas del sistema. La salida del LLM se valida contra los datos de la base antes de mostrarse, y nunca se inventa. A cada proveedor solo sale texto anonimizado (RN-42).
