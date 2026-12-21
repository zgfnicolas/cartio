# Casos de uso, transacciones y comunicación entre módulos

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

## Un servicio con fábrica y transacción
Canjear una recompensa toca tres cosas: valida el cartón, descuenta los sellos que vencen antes (RN-09) y crea el canje (RN-07). Todo en una transacción:

```ts
// redemptions.rules.ts — puro, testeable sin dobles
export function pickStamps(stamps: readonly Stamp[], required: number, now: Date): Result<readonly StampId[], "INSUFFICIENT_STAMPS"> {
  const valid = stamps.filter((s) => s.expiresAt > now).toSorted((a, b) => +a.obtainedAt - +b.obtainedAt); // RN-06, RN-09
  return valid.length < required ? err("INSUFFICIENT_STAMPS") : ok(valid.slice(0, required).map((s) => s.id));
}
```
```ts
// redemptions.service.ts
type Deps = Readonly<{
  db: Db;
  repo: RedemptionsRepository;
  stamps: Pick<StampsService, "validForCustomer" | "consume">;   // otro módulo, por su servicio
  merchants: Pick<MerchantsService, "activeReward">;
  clock: () => Date;
}>;

export function createRedemptionsService(deps: Deps) {
  return {
    async request(actor: Actor, rewardId: string): Promise<RedemptionDTO> {
      return deps.db.transaction(async (tx) => {
        const reward = await deps.merchants.activeReward(tx, rewardId);         // 404 si no existe
        const stamps = await deps.stamps.validForCustomer(tx, actor.userId, reward.merchantId);
        const picked = pickStamps(stamps, reward.stampsRequired, deps.clock());
        if (!picked.ok) throw new ConflictError("Todavía no tenés los sellos para esta recompensa");
        const redemption = await deps.repo.insert(tx, { userId: actor.userId, rewardId, status: "pending" });
        await deps.stamps.consume(tx, picked.value, redemption.id);                          // RN-07: primer paso
        return toRedemptionDTO(redemption);
      });
    },
  };
}
export type RedemptionsService = ReturnType<typeof createRedemptionsService>;
```
- El servicio que coordina abre la transacción; los demás reciben `tx` como primer argumento y participan de la misma.
- Las dependencias se declaran con `Pick<>`: el servicio dice solo lo que usa, y el test le pasa un fake chico.
- El reloj se inyecta: RN-02, RN-03 y RN-06 se prueban con fechas fijas.
- Nombres de intención (`request`, `deliver`), no un `RedemptionsService.process` de 800 líneas.
- El servicio devuelve DTOs, nunca la fila de Drizzle.

## Composition root
```ts
// Ejemplo (el grafo real se arma en apps/api/src/server.ts); el único lugar que arma el grafo
export async function createDeps(env: Env, logger: Logger) {
  const db = createDb(env.DATABASE_URL);
  const clock = () => new Date();
  const merchants = createMerchantsService({ db, repo: merchantsRepository, clock });
  const stamps = createStampsService({ db, repo: stampsRepository, clock });
  const redemptions = createRedemptionsService({ db, repo: redemptionsRepository, stamps, merchants, clock });
  return { db, merchants, stamps, redemptions, closeDb: () => db.$client.end() /* según el driver */ };
}
export type Deps = Awaited<ReturnType<typeof createDeps>>;
```
- Sin contenedor de DI: la composición manual es explícita, tipada y alcanza.
- El orden de creación hace visible un ciclo: si `stamps` necesita `redemptions` y `redemptions` necesita `stamps`, no compila sin trampas. Eso es la señal de que la frontera está mal.
- Las rutas reciben los servicios ya armados (`reviewsRoutes(deps)`); nunca los crean.

## Cómo se hablan los módulos
| Necesidad | Mecanismo |
|---|---|
| Un dato o una acción de otro módulo en la misma request | Llamar a su servicio (con `tx` si es parte de la transacción) |
| Reaccionar a un hecho en el mismo proceso (recalcular la puntuación cacheada del comercio al publicar una reseña) | Llamada explícita al servicio dueño dentro de la transacción, o después del commit si puede fallar sin romper lo principal |
| Un efecto externo que no se puede perder (correo de verificación, aviso al dueño) | Fila en una tabla de outbox en la misma transacción, procesada después por un disparador externo (no hay colas pagas). Crear la tabla es una migración: requiere confirmación |
| Un efecto externo que se puede reintentar a mano | Después del commit, con el error logueado |
| Lectura compuesta frecuente (métricas del dueño, panel del admin) | Una consulta propia en el repositorio del módulo que la necesita, documentada como contrato de lectura |

- Un módulo nunca escribe tablas de otro. Leer tablas ajenas solo con una consulta documentada como contrato.
- **Ciclos.** Si A llama a B y B llama a A, hay tres salidas:
  - mover la regla compartida al módulo dueño del dato;
  - extraer un tercer módulo;
  - reemplazar una de las dos direcciones por una llamada después del commit.
- Las consultas al asistente (`assistant`) leen comercios, menús y reseñas por los servicios de esos módulos o por una consulta de lectura documentada, nunca escribiendo en ellos.

## Errores y contexto en los bordes
- Errores esperados como errores del módulo (`ReviewError`, `RedemptionError`…, que el controlador traduce a `ApiError`); inesperados (base caída, bug) suben solos.
- Un solo traductor a HTTP: el middleware de errores (`express-backend-engineering`). Se loguea una vez, ahí, solo lo inesperado y los 5xx.
- `AsyncLocalStorage` solo para correlación (`requestId`). El actor, el comercio y los permisos son **parámetros explícitos** del servicio: un dato de negocio escondido en el contexto es un bug de autorización esperando a ocurrir.
- Timeouts, logs y métricas en los bordes (middlewares, cliente del proveedor de IA); las reglas no los conocen.

## Tests por capa
| Capa | Test | Dobles |
|---|---|---|
| `*.rules.ts` | Unitario puro; un caso por RN (`rn09 descuenta los sellos que vencen antes`) | Ninguno |
| Servicio | Comportamiento del caso de uso | Repositorio falso en memoria + reloj fijo + `db.transaction` falso que ejecuta el callback |
| Repositorio | Integración contra PostgreSQL real (Testcontainers): restricciones, PostGIS, pgvector | Ninguno |
| Rutas | Supertest contra `createApp`: validación, políticas, errores | Base de test |
| Arquitectura | `npm run lint` con las reglas de capas | — |
| Arranque | Un test que llama a `createDeps` y `createApp` y verifica que la app levanta | — |

- Un fake por repositorio, reutilizado en toda la suite. Si cada test necesita configurar mocks distintos, la dependencia es demasiado ancha: achicala con `Pick<>`.

## Antipatrones
Carpetas globales `controllers/`, `services/`, `repositories/` · carpetas `domain/` o puertos sin un ADR · interfaces por cada clase · `BaseRepository<T>` genérico · lógica en rutas, controladores, middlewares o repositorios · `req`/`res` en servicios · errores HTTP lanzados desde un servicio · filas de Drizzle devueltas al cliente · `db` importado desde cualquier lado · repositorios ajenos · escribir tablas de otro módulo · ciclos "resueltos" con imports dentro de funciones · `shared/` como basurero · servicio de 3.000 líneas · transacción abierta en el controlador · correos o Groq dentro de la transacción · efectos que no se pueden perder sin outbox · actor o comercio escondidos en `AsyncLocalStorage` · `new Date()` dentro de una regla · mocks para todo y cero integración · arquitectura documentada pero no verificada · abstraer antes de tener una razón de cambio.

## Definition of Done
**Estructura**
- El módulo tiene sus cuatro archivos; las reglas puras están en `.rules.ts` cuando hay una razón concreta.
- Sin imports a repositorios ajenos ni ciclos; las reglas de lint de capas en verde (si están activas).

**Casos de uso**
- Servicios con fábrica y dependencias declaradas con `Pick<>`; reloj inyectado.
- Transacción abierta en el servicio coordinador, con `tx` pasado a quienes participan; nada externo adentro.
- Autorización por objeto en el servicio o la consulta; actor explícito.

**Bordes**
- Entrada validada en la ruta; errores de dominio traducidos solo en el middleware; DTOs de salida.

**Calidad**
- Reglas sin dobles; servicios con fakes; repositorios con integración real; test de arranque.
- `npm test`, `npm run lint` y `npm run typecheck` en verde.
- Si cambió la arquitectura, `docs/sad.md` y un ADR en el mismo cambio.
