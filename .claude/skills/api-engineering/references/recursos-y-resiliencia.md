# Recursos, concurrencia, caché y resiliencia

## Paginación por cursor (keyset)
```ts
// Cursor opaco atado al orden y a los filtros
const CursorSchema = z.strictObject({ creadoEn: z.iso.datetime(), id: z.uuid(), f: z.string() }); // f = hash de los filtros
export const codificar = (c: z.infer<typeof CursorSchema>) => Buffer.from(JSON.stringify(c)).toString('base64url');
export const decodificar = (s: string) => CursorSchema.parse(JSON.parse(Buffer.from(s, 'base64url').toString()));

// resenas.repository.ts — WHERE comercio_id = $1 AND (creado_en, id) < ($2, $3) ORDER BY creado_en DESC, id DESC LIMIT $n + 1
const filas = await tx.select().from(resenas)
  .where(and(
    eq(resenas.comercioId, comercioId),
    cursor ? sql`(${resenas.creadoEn}, ${resenas.id}) < (${cursor.creadoEn}, ${cursor.id})` : undefined,
  ))
  .orderBy(desc(resenas.creadoEn), desc(resenas.id))
  .limit(limite + 1);
const hayMas = filas.length > limite;
return { data: filas.slice(0, limite), siguiente: hayMas ? codificar(/* última fila */) : null };
```
- El orden total `(creado_en, id)` necesita un índice compuesto que empiece por el filtro (`comercio_id`). Crearlo es una migración: requiere confirmación.
- El `sql` con plantilla de Drizzle parametriza los valores. Nunca `sql.raw`.
- Offset solo para listas chicas (paneles de admin). Si no querés que el cursor se pueda manipular, firmalo con HMAC.

## Concurrencia optimista (ETag / If-Match)
Para lo que editan varias personas a la vez (el menú de un comercio entre el dueño y los empleados):
```ts
// GET: ETag desde la versión persistida
res.set('ETag', `"${plato.version}"`).set('Cache-Control', 'private, no-cache').json(aDto(plato));

// PATCH: exige la versión que leyó el cliente
const ifMatch = req.get('if-match');
if (!ifMatch) throw new PreconditionRequiredError();          // 428
const actualizado = await repo.actualizarSiVersion(tx, id, Number(ifMatch.replaceAll('"', '')), cambios);
// UPDATE platos SET …, version = version + 1 WHERE id = $1 AND comercio_id = $2 AND version = $3 RETURNING *
if (!actualizado) throw new PreconditionFailedError();        // 412: recargá y reintentá
```
- `412` = la versión está desactualizada. `409` = la transición viola una regla de negocio.
- Necesita la columna `version` y dos códigos nuevos en la jerarquía de errores: cambio de esquema → confirmación.

## Caché
- Datos de un usuario: `Cache-Control: no-store` (regla api.md).
- Datos públicos (menú, ficha del comercio): `public, max-age=60, stale-while-revalidate=300` + `ETag` → `304` con `If-None-Match`.
- Caché en memoria del proceso solo acotada (LRU + TTL) y para datos no críticos. Se pierde cuando Render duerme la API.
- Nunca servir datos viejos en saldos de sellos, permisos ni canjes.

## Idempotencia
- Lo preferido es una restricción natural: RN-02 (índice único por cliente, comercio y día de negocio), RN-03 (`UPDATE tokens_qr SET usado_en = now() WHERE id = $1 AND usado_en IS NULL RETURNING`) y RN-11 (índice único en `resenas.visita_id`). Si el insert choca con la restricción, el error de PostgreSQL (`23505`) se traduce a un `ConflictError` en el repositorio.
- Si no hay restricción natural, `Idempotency-Key` guardada en PostgreSQL (tabla y respuestas en `express-backend-engineering`).
- Nunca "check-then-insert" sin restricción: dos requests concurrentes pasan las dos el chequeo.

## Operaciones largas
`POST` → `202 Accepted` + `Location: /api/v1/operaciones/{id}`. El recurso tiene los estados `pendiente → en_curso → ok | error`, la misma autorización que el recurso final y un vencimiento documentado. Si hace falta progreso en vivo, SSE sobre ese recurso.

## SSE (respuesta de la IA en vivo)
`text/event-stream`, un `id:` por evento, un heartbeat (comentario) cada 15–30 s, la desconexión del cliente aborta la llamada a Groq y la autenticación es la misma Bearer de siempre (se consume con `fetch` y un lector de stream, no con `EventSource`, que no manda headers).

## Dependencias remotas
**Presupuesto de tiempo** (ejemplo para la IA): 20 s en total → base 1 s, búsqueda vectorial 1 s, Groq 15 s y el resto de margen. El timeout de cada dependencia es menor o igual a lo que queda del presupuesto.

```ts
const REINTENTABLES = new Set([429, 502, 503, 504]);

export async function llamarExterno(url: string, init: RequestInit & { idempotente: boolean; deadline: number }) {
  const maxIntentos = init.idempotente ? 3 : 1; // nunca reintentar escrituras sin clave
  for (let intento = 1; ; intento++) {
    const resta = init.deadline - Date.now();
    if (resta <= 0) throw new DependencyError('Se agotó el tiempo', { url });
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(Math.min(5_000, resta)) });
      if (!REINTENTABLES.has(res.status) || intento >= maxIntentos) return res;
      await esperar(demora(intento, res.headers.get('retry-after')));
    } catch (err) {
      if (intento >= maxIntentos || !esTransitorio(err)) throw err;
      await esperar(demora(intento, null));
    }
  }
}
const demora = (intento: number, retryAfter: string | null) =>
  retryAfter ? Math.min(Number(retryAfter) * 1000, 10_000)
             : Math.random() * Math.min(100 * 2 ** intento, 2_000); // full jitter
```
- No se reintentan 400, 401, 403, 404 ni 422. Se respeta `Retry-After`. Los reintentos van en una sola capa (no en el cliente y en el servidor a la vez).
- Fallbacks por dominio: si cae la IA, "el asistente no está disponible ahora"; si cae Storage, el comercio se muestra sin imágenes; si cae la verificación de permisos, se niega.
- Load shedding: con la concurrencia saturada, `503` + `Retry-After` temprano.
