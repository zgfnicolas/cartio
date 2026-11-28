# Tipos

## type vs interface
| Usar `interface` | Usar `type` |
|---|---|
| Forma de objeto que se extiende (`extends`) o que implementa una clase | Uniones y uniones discriminadas |
| Contratos públicos donde se quiere declaration merging | Tuplas, tipos de función, alias de primitivos |
| Jerarquías grandes (`interface extends` se cachea mejor que `A & B & C`) | Mapped, conditional y template literal types |
| — | Tipos derivados (`z.infer`, `ReturnType`, `typeof obj[keyof typeof obj]`) |

Regla del equipo: `type` por defecto e `interface` cuando se extiende o se implementa. Ser consistente pesa más que la elección.

```ts
type VisitStatus =
  | { readonly status: 'pending'; readonly tokenId: QrTokenId }
  | { readonly status: 'validated'; readonly tokenId: QrTokenId; readonly validatedAt: Date }
  | { readonly status: 'rejected'; readonly tokenId: QrTokenId; readonly reason: RejectionReason };

type Handler<E> = (event: E, signal: AbortSignal) => Promise<void>;
```

## Tipos compartidos con la web
Los esquemas que usan la API y la web viven en `packages/shared` y los tipos se derivan con `z.infer`. No se duplica la misma forma a mano en los dos lados.

```ts
export const CreateReviewBody = z.strictObject({
  visitId: z.uuid(),
  score: z.number().int().min(1).max(5),
  text: z.string().trim().min(1).max(1000),
});
export type CreateReviewBody = z.infer<typeof CreateReviewBody>;
```

## Constantes en lugar de enum
```ts
// Roles globales (viajan en el token) y roles por comercio (merchant_members): dos uniones distintas
export const RoleGlobal = { Customer: 'customer', Admin: 'admin' } as const;
export type RoleGlobal = (typeof RoleGlobal)[keyof typeof RoleGlobal];
export const MerchantRole = { Owner: 'dueño', Staff: 'staff' } as const;
export type MerchantRole = (typeof MerchantRole)[keyof typeof MerchantRole];
```
Se borran en runtime, no tienen la semántica rara del enum numérico y la unión se usa directo en `switch`. Los valores salen de `docs/roles.md`: no inventes roles.

## satisfies, as const y tablas tipadas
```ts
type Plan = 'free' | 'featured';

const PHOTO_LIMIT = {
  free: 3,
  featured: 20,
} as const satisfies Record<Plan, number>; // falla si falta o sobra una clave y conserva los literales
```
- `satisfies` valida contra un tipo sin ensanchar el valor.
- `as` se reserva para cuando sabés algo que TS no puede inferir, y va documentado en esa línea.
- Dinero en enteros (centavos) o `bigint`, nunca `number` con decimales.

## Branded types para IDs y valores validados
```ts
declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };

export type UserId = Brand<string, 'UserId'>;
export type MerchantId = Brand<string, 'MerchantId'>;
export type Email = Brand<string, 'Email'>;

// El único lugar con `as`: el esquema que valida
export const EmailSchema = z.email().trim().toLowerCase().transform((s) => s as Email);
// getStampCard(userId, merchantId) no compila si se invierten los argumentos
```

## Exhaustividad y aserciones
```ts
export function assertNever(value: never, message = 'Caso no contemplado'): never {
  throw new UnreachableError(`${message}: ${JSON.stringify(value)}`);
}

export function describeVisit(v: VisitStatus): string {
  switch (v.status) {
    case 'pending': return 'Esperando validación';
    case 'validated':  return `Validada el ${v.validatedAt.toISOString()}`;
    case 'rejected': return `Rechazada: ${v.reason}`;
    default:          return assertNever(v); // un estado nuevo rompe la compilación acá
  }
}

export function assertDefined<T>(value: T | null | undefined, que: string): asserts value is T {
  if (value == null) throw new InvariantError(`${que} es requerido`);
}
```

## Genéricos con propósito
- Un parámetro genérico tiene que aparecer en al menos dos posiciones (entrada y salida). Si aparece en una sola, es un `as` disfrazado.
- `const` type parameters para inferir literales. `NoInfer<T>` para que un argumento no participe de la inferencia.

```ts
function pick<T extends object, const K extends readonly (keyof T)[]>(obj: T, keys: K): Pick<T, K[number]> {
  return Object.fromEntries(keys.map((k) => [k, obj[k]])) as Pick<T, K[number]>; // cast acotado y localizado
}
```

## Inmutabilidad
- `readonly` en propiedades; `readonly T[]`, `ReadonlyMap` y `ReadonlySet` en parámetros.
- Métodos que no mutan: `toSorted`, `toReversed`, `toSpliced`, `with`. Para copias profundas, `structuredClone` (no `JSON.parse(JSON.stringify(x))`).
- `Object.freeze` solo en constantes exportadas. En hot paths alcanza con `readonly` en los tipos.

## Flujo de control
```ts
// Guard clauses: precondiciones arriba y el camino feliz a la vista
export function canRedeem(stampCard: StampCard, reward: Reward): Result<true, RedemptionError> {
  if (!reward.active) return err({ kind: 'reward_inactiva' });
  if (stampCard.stamps < reward.stampsRequired) return err({ kind: 'stamps_insufficient', faltan: reward.stampsRequired - stampCard.stamps });
  return ok(true);
}

// Mapa de handlers en lugar de if/else repetidos (OCP + exhaustividad)
const handlers = {
  'visit.validated': onVisitValidated,
  'redemption.delivered': onRedemptionDelivered,
} satisfies { [K in DomainEvent['type']]: Handler<Extract<DomainEvent, { type: K }>> };
```
- `const` por defecto; `let` solo para acumuladores locales; nunca `var`.
- Flechas para funciones puras chicas; `function` con nombre para las funciones de módulo (mejor stack trace).
- Objeto de opciones con defaults (`{ limit = 50, signal }`) en lugar de booleanos posicionales (`fn(true, false)`).
- `?.` y `??` sin esconder la intención: `merchant.address?.ciudad ?? 'Sin ciudad'`.
