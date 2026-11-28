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
type EstadoVisita =
  | { readonly estado: 'pendiente'; readonly tokenId: TokenQrId }
  | { readonly estado: 'validada'; readonly tokenId: TokenQrId; readonly validadaEn: Date }
  | { readonly estado: 'rechazada'; readonly tokenId: TokenQrId; readonly motivo: MotivoRechazo };

type Handler<E> = (evento: E, signal: AbortSignal) => Promise<void>;
```

## Tipos compartidos con la web
Los esquemas que usan la API y la web viven en `packages/shared` y los tipos se derivan con `z.infer`. No se duplica la misma forma a mano en los dos lados.

```ts
export const CrearResenaBody = z.strictObject({
  visitaId: z.uuid(),
  puntaje: z.number().int().min(1).max(5),
  texto: z.string().trim().min(1).max(1000),
});
export type CrearResenaBody = z.infer<typeof CrearResenaBody>;
```

## Constantes en lugar de enum
```ts
// Roles globales (viajan en el token) y roles por comercio (miembros_comercio): dos uniones distintas
export const RolGlobal = { Cliente: 'cliente', Admin: 'admin' } as const;
export type RolGlobal = (typeof RolGlobal)[keyof typeof RolGlobal];
export const RolComercio = { Dueno: 'dueño', Empleado: 'empleado' } as const;
export type RolComercio = (typeof RolComercio)[keyof typeof RolComercio];
```
Se borran en runtime, no tienen la semántica rara del enum numérico y la unión se usa directo en `switch`. Los valores salen de `docs/roles.md`: no inventes roles.

## satisfies, as const y tablas tipadas
```ts
type Plan = 'gratis' | 'destacado';

const LIMITE_FOTOS = {
  gratis: 3,
  destacado: 20,
} as const satisfies Record<Plan, number>; // falla si falta o sobra una clave y conserva los literales
```
- `satisfies` valida contra un tipo sin ensanchar el valor.
- `as` se reserva para cuando sabés algo que TS no puede inferir, y va documentado en esa línea.
- Dinero en enteros (centavos) o `bigint`, nunca `number` con decimales.

## Branded types para IDs y valores validados
```ts
declare const marca: unique symbol;
export type Brand<T, B extends string> = T & { readonly [marca]: B };

export type UsuarioId = Brand<string, 'UsuarioId'>;
export type ComercioId = Brand<string, 'ComercioId'>;
export type Email = Brand<string, 'Email'>;

// El único lugar con `as`: el esquema que valida
export const EmailSchema = z.email().trim().toLowerCase().transform((s) => s as Email);
// obtenerCarton(usuarioId, comercioId) no compila si se invierten los argumentos
```

## Exhaustividad y aserciones
```ts
export function assertNever(valor: never, mensaje = 'Caso no contemplado'): never {
  throw new UnreachableError(`${mensaje}: ${JSON.stringify(valor)}`);
}

export function describirVisita(v: EstadoVisita): string {
  switch (v.estado) {
    case 'pendiente': return 'Esperando validación';
    case 'validada':  return `Validada el ${v.validadaEn.toISOString()}`;
    case 'rechazada': return `Rechazada: ${v.motivo}`;
    default:          return assertNever(v); // un estado nuevo rompe la compilación acá
  }
}

export function assertDefined<T>(valor: T | null | undefined, que: string): asserts valor is T {
  if (valor == null) throw new InvariantError(`${que} es requerido`);
}
```

## Genéricos con propósito
- Un parámetro genérico tiene que aparecer en al menos dos posiciones (entrada y salida). Si aparece en una sola, es un `as` disfrazado.
- `const` type parameters para inferir literales. `NoInfer<T>` para que un argumento no participe de la inferencia.

```ts
function pick<T extends object, const K extends readonly (keyof T)[]>(obj: T, claves: K): Pick<T, K[number]> {
  return Object.fromEntries(claves.map((k) => [k, obj[k]])) as Pick<T, K[number]>; // cast acotado y localizado
}
```

## Inmutabilidad
- `readonly` en propiedades; `readonly T[]`, `ReadonlyMap` y `ReadonlySet` en parámetros.
- Métodos que no mutan: `toSorted`, `toReversed`, `toSpliced`, `with`. Para copias profundas, `structuredClone` (no `JSON.parse(JSON.stringify(x))`).
- `Object.freeze` solo en constantes exportadas. En hot paths alcanza con `readonly` en los tipos.

## Flujo de control
```ts
// Guard clauses: precondiciones arriba y el camino feliz a la vista
export function puedeCanjear(carton: Carton, recompensa: Recompensa): Result<true, ErrorCanje> {
  if (!recompensa.activa) return err({ kind: 'recompensa_inactiva' });
  if (carton.sellos < recompensa.sellosNecesarios) return err({ kind: 'sellos_insuficientes', faltan: recompensa.sellosNecesarios - carton.sellos });
  return ok(true);
}

// Mapa de handlers en lugar de if/else repetidos (OCP + exhaustividad)
const handlers = {
  'visita.validada': alValidarVisita,
  'canje.entregado': alEntregarCanje,
} satisfies { [K in EventoDominio['tipo']]: Handler<Extract<EventoDominio, { tipo: K }>> };
```
- `const` por defecto; `let` solo para acumuladores locales; nunca `var`.
- Flechas para funciones puras chicas; `function` con nombre para las funciones de módulo (mejor stack trace).
- Objeto de opciones con defaults (`{ limite = 50, signal }`) en lugar de booleanos posicionales (`fn(true, false)`).
- `?.` y `??` sin esconder la intención: `comercio.direccion?.ciudad ?? 'Sin ciudad'`.
