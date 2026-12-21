---
name: typescript-engineering
description: Prácticas senior de TypeScript para escribir, revisar y refactorizar código de Cartio (apps/api, apps/web, packages/shared) — tsconfig estricto, type vs interface, uniones discriminadas, branded types para IDs, satisfies, switch exhaustivo con never, jerarquía de errores y Result, funcional vs clases, SOLID/KISS/DRY/YAGNI con criterio, Big-O y Map/Set, async con AbortSignal y concurrencia acotada, límites de tamaño y complejidad, ESLint type-aware. Usala siempre que escribas o revises código TypeScript, aunque el pedido no diga "TypeScript": tipos, errores, refactors, funciones nuevas, rendimiento de colecciones, promesas o lint.
---

# Ingeniería TypeScript

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `.agents/rules/` o `docs/adr/`, mandan esos.

**Prioridades:** correctitud → seguridad → legibilidad → simplicidad → mantenibilidad → rendimiento medido → concisión. Conciso significa menos conceptos y ramas, no menos caracteres.

Skills relacionadas: `node-backend-engineering` (runtime y procesos), `express-backend-engineering` (HTTP), `api-engineering` (contrato REST), `identity-sessions-authorization` (auth), `js-project-configuration` (npm, tsconfig y CI).

## 0. Modo de trabajo

### 0.1 Antes de escribir
- **Runtime:** `apps/api` corre en Node 26 y `apps/web` en Next.js (App Router; Server y Client Components, ADR 0013). Revisá el `tsconfig` del workspace y el `tsconfig.base.json` antes de suponer flags.
- **Estilo del repo:** funciones fábrica para inyectar dependencias (ADR 0008), errores de dominio lanzados por los servicios, Zod en los bordes. Antes de crear un helper, buscá si ya existe en `packages/shared` o en el módulo.
- **Escala:** estimá cuánto pueden crecer las colecciones (menús, reseñas, visitas). De eso dependen la estructura y el Big-O.

### 0.2 Qué entregar
- Código que compila con el tsconfig del proyecto y pasa `npm run lint`, `npm run typecheck` y `npm test`, sin `any` ni `as` injustificados.
- Si la colección puede crecer, una línea con la complejidad en tiempo y memoria.
- Si partís un archivo o creás una abstracción, el motivo: una responsabilidad nueva, un cambio que va por separado o testing.

### 0.3 Reglas duras
- `strict` y los flags de [references/tooling.md](references/tooling.md). Solo sintaxis borrable (`erasableSyntaxOnly`): sin `enum`, sin `namespace` con runtime y sin parameter properties.
- Datos externos (body, query, JSON de terceros, `localStorage`, variables de entorno) entran como `unknown` y se validan con Zod en el borde.
- Estados modelados para que los inválidos no compilen: uniones discriminadas y branded types. Todo `switch` sobre una unión termina en `assertNever`.
- Errores con jerarquía propia, `code` tipado y `cause` preservada. Nunca un `catch` vacío ni un re-throw que no agregue nada. Se loguean una sola vez, en el borde.
- Sin O(n²) evitable sobre colecciones que pueden crecer.
- Archivo ≤ 400 líneas (objetivo) y ≤ 1000 (límite). Función ≤ 40 líneas, ≤ 3 parámetros posicionales, anidamiento ≤ 3 y complejidad cognitiva ≤ 15.
- Sin dependencias circulares. Las dependencias van hacia abajo: rutas → controlador → servicio → repositorio.
- Todo I/O con timeout o `AbortSignal`, concurrencia acotada y nada pesado de CPU en el event loop.
- Nombres de dominio en español y camelCase en TS (AGENTS.md).

## 1. Núcleo

### Tipos
`type` por defecto; `interface` solo cuando algo se extiende o lo implementa una clase.

```ts
// Constantes en lugar de enum: se borran en runtime y la unión sirve en switch y en Zod
export const RedemptionStatus = { Pending: 'pending', Delivered: 'delivered', Expired: 'expired' } as const;
export type RedemptionStatus = (typeof RedemptionStatus)[keyof typeof RedemptionStatus];
export const REDEMPTION_STATUSES = Object.values(RedemptionStatus); // z.enum(REDEMPTION_STATUSES)

// Branded types: un MerchantId no se puede pasar donde va un UserId
declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };
export type UserId = Brand<string, 'UserId'>;
export type MerchantId = Brand<string, 'MerchantId'>;
```

### Errores: excepción o `Result`
| Caso | Mecanismo |
|---|---|
| Falla esperable que decide el llamador (regla de negocio, input inválido) | `Result<T, E>` o error de dominio, según lo que ya use el módulo |
| Falla de infraestructura o bug (base caída, timeout, invariante rota) | `throw` de un error; en Cartio sube sin traducir y `errorHandler` responde 500 (o `ApiError` 503 si la dependencia falló) |
| Regla de negocio que termina en una respuesta HTTP | Error del módulo (`ReviewError`, `RedemptionError`…) que el controlador traduce a `ApiError`; `errorHandler` lo serializa como RFC 9457 |

### Diseño
- Funciones y módulos para transformaciones puras, validación y casos de uso sin estado.
- Clases solo para proteger invariantes con `#privado` o para recursos con ciclo de vida.
- Composición antes que herencia. La única herencia aceptada es la de los errores.
- Ninguna abstracción sin una razón concreta: una segunda implementación real, testing o un borde externo.

### Colecciones
Buscar con `find` o `includes` dentro de un loop → indexar antes en un `Map` o un `Set`. Un `reduce` con spread del acumulador → `new Map(...)`. `filter().length > 0` → `some`. Agrupar → `Map.groupBy`.

### Async
- Independientes en paralelo con `Promise.all`; listas grandes con un límite de concurrencia.
- Nunca `forEach(async …)`.
- Sin promesas flotantes: si es fire-and-forget, `void p.catch(log)` explícito.

## 2. Referencias (leé la que corresponda)
| Archivo | Cuándo |
|---|---|
| [references/types.md](references/types.md) | Diseñar tipos: uniones, branded, `satisfies`, genéricos, exhaustividad, inmutabilidad |
| [references/errors.md](references/errors.md) | Jerarquía de errores, `Result`, contexto y `cause`, traducción en el borde, `using` |
| [references/design.md](references/design.md) | Funcional vs clases, SOLID/DRY/KISS/YAGNI, cohesión, acoplamiento y cómo partir archivos |
| [references/complexity-and-async.md](references/complexity-and-async.md) | Big-O, Map/Set, iteradores lazy, patrones O(n²), promesas, cancelación y concurrencia |
| [references/tooling.md](references/tooling.md) | tsconfig, reglas de ESLint, límites medidos, antipatrones y Definition of Done |
