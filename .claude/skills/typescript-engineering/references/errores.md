# Errores

Antes de crear clases de error, buscá la jerarquía que ya tiene la API (`NotFoundError`, `ConflictError`, `ForbiddenError` según `.agents/rules/api.md`) y extendela. No crees una segunda.

## Jerarquía (compatible con type stripping)
```ts
export type ErrorCode =
  | 'VALIDATION_FAILED' | 'NOT_FOUND' | 'CONFLICT' | 'UNAUTHENTICATED' | 'FORBIDDEN'
  | 'RATE_LIMITED' | 'DEPENDENCY_FAILED' | 'TIMEOUT' | 'UNAVAILABLE' | 'INVARIANT_VIOLATION' | 'UNREACHABLE';

export abstract class AppError extends Error {
  abstract readonly code: ErrorCode;
  readonly details: Readonly<Record<string, unknown>>;
  constructor(message: string, details: Record<string, unknown> = {}, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
    this.details = details;
  }
}

export class NotFoundError extends AppError {
  readonly code = 'NOT_FOUND';
  constructor(recurso: string, id: string) { super(`${recurso} no encontrado`, { recurso, id }); }
}
export class ConflictError extends AppError { readonly code = 'CONFLICT'; }
export class ForbiddenError extends AppError { readonly code = 'FORBIDDEN'; }
export class UnauthenticatedError extends AppError { readonly code = 'UNAUTHENTICATED'; }
export class DependencyError extends AppError { readonly code = 'DEPENDENCY_FAILED'; }
// 503: la API está saturada o la base no responde; el cliente puede reintentar después de Retry-After
export class UnavailableError extends AppError {
  readonly code = 'UNAVAILABLE';
  readonly reintentarEnSegundos: number;
  constructor(message: string, reintentarEnSegundos = 2, options?: ErrorOptions) {
    super(message, { reintentarEnSegundos }, options);
    this.reintentarEnSegundos = reintentarEnSegundos;
  }
}
export class InvariantError extends AppError { readonly code = 'INVARIANT_VIOLATION'; }
export class UnreachableError extends AppError { readonly code = 'UNREACHABLE'; }
```
- Sin parameter properties (`constructor(public readonly code…)`): no se pueden borrar.
- Los errores de programación (`TypeError`, `InvariantError`) no se "recuperan": se dejan subir y se corrige el código.

## Excepciones vs Result
| Caso | Mecanismo |
|---|---|
| Falla esperable que decide el llamador | `Result<T, E>` |
| Falla excepcional o de infraestructura | `throw` de un `AppError` |
| Hot path con fallas frecuentes | `Result` (lanzar cuesta por la captura del stack) |

```ts
export type Result<T, E = AppError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

type ErrorVisita = { kind: 'ya_registrada_hoy' } | { kind: 'token_vencido' } | { kind: 'token_usado' };

// RN-02, RN-03
export function evaluarVisita(token: TokenQr, ultimaVisita: Date | null, ahora: Date): Result<void, ErrorVisita> {
  if (token.usadoEn) return err({ kind: 'token_usado' });
  if (ahora.getTime() - token.emitidoEn.getTime() > 60_000) return err({ kind: 'token_vencido' });
  if (ultimaVisita && mismoDiaNegocio(ultimaVisita, ahora)) return err({ kind: 'ya_registrada_hoy' });
  return ok(undefined);
}
```
El servicio decide cómo mapear cada `kind` a un error de dominio (por ejemplo, `ConflictError`). No mezcles estilos sin una regla: si el módulo ya lanza errores de dominio, seguí así.

## Contexto, borde y una sola vez
```ts
try {
  await repo.guardarResena(tx, resena);
} catch (error) {
  throw new DependencyError('No se pudo guardar la reseña', { visitaId: resena.visitaId }, { cause: error });
}
```
- `catch` solo para agregar contexto, traducir, recuperar, liberar recursos o emitir telemetría.
- El único lugar que loguea y traduce a HTTP es el middleware de errores (ver `express-backend-engineering`). Las capas de adentro agregan contexto con `cause` y `details`.
- La tabla `code → status` usa `satisfies Record<ErrorCode, number>`, así un código nuevo obliga a mapearlo.
- `Promise.allSettled` + `AggregateError` cuando importan todas las fallas.
- `unhandledRejection` y `uncaughtException`: loguear y terminar el proceso (ver `node-backend-engineering`).

## Recursos con `using`
```ts
await using lock = await adquirirLock(`canje:${canjeId}`); // se libera al salir del bloque, aun con error
```
Si el recurso no implementa `Symbol.asyncDispose`, usá `try/finally`.
