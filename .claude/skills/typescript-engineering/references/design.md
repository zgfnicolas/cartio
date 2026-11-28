# Diseño: funcional, clases, principios y estructura

## Cuándo funciones y cuándo clases
| Funciones y módulos | Clases |
|---|---|
| Transformaciones puras, validación, cálculo, mapeos DTO ↔ dominio | Estado con invariantes que hay que proteger |
| Pipelines (`map`, `filter`, iteradores) | Recursos con ciclo de vida (pools, clientes, conexiones) |
| Estrategias intercambiables como `Record` o parámetros | Contratos que exige un framework (errores) |
| Casos de uso sin estado con dependencias inyectadas | Varias operaciones sobre los mismos datos privados (`#field`) |

En Cartio los servicios se arman con funciones fábrica (ADR 0008):

```ts
// stamps.service.ts — dependencias por parámetro, sin contenedor de DI
type Deps = Readonly<{
  repo: Pick<StampsRepository, 'findStampCard' | 'addStamp'>; // ISP: solo lo que usa
  tokens: Pick<TokensService, 'consume'>;
  clock: () => Date;
}>;

export function createStampsService(deps: Deps) {
  return {
    async registerVisit(userId: UserId, qrToken: string): Promise<StampCard> {
      const token = await deps.tokens.consume(qrToken, deps.clock()); // RN-03
      // … RN-01, RN-02
    },
  };
}
export type StampsService = ReturnType<typeof createStampsService>;
```
La composición se hace una vez, en el arranque de la app: `createStampsService({ repo: stampsRepo, tokens: tokensService, clock: () => new Date() })`. Así se testea con un repositorio falso y un reloj fijo.

### Clase que protege invariantes
```ts
export class StampCard {
  readonly id: StampCardId;
  #stamps = 0;
  readonly #required: number;

  private constructor(id: StampCardId, required: number) { this.id = id; this.#required = required; }
  static create(id: StampCardId, required: number): StampCard { return new StampCard(id, required); }

  addStamp(): Result<void, 'STAMP_CARD_COMPLETO'> {
    if (this.#stamps >= this.#required) return err('STAMP_CARD_COMPLETO');
    this.#stamps++;
    return ok(undefined);
  }
  get stamps(): number { return this.#stamps; }
}
```
- `#privado` da privacidad real en runtime; `private` de TS es solo de compilación.
- Sin parameter properties.
- Una clase con solo métodos `static` es un módulo. Sin getters y setters triviales.

## Principios con criterio
| Principio | En TS significa | Señal de violación |
|---|---|---|
| SRP | Un módulo cambia por una sola razón | Imports de capas distintas en el mismo archivo; una "y" en el nombre (`validateAndSave`) |
| OCP | Un caso nuevo es una entrada nueva en un `Record` o una unión | `switch` sobre el mismo discriminante en varios archivos |
| LSP | Las implementaciones respetan el contrato, incluidos errores y efectos | `instanceof` para decidir comportamiento |
| ISP | Parámetros con `Pick<>` o tipos de función mínimos | Recibir un repositorio entero para usar un método |
| DIP | El servicio recibe sus dependencias | Un servicio que importa `db` de Drizzle (solo el repositorio lo usa) |
| DRY | Una regla de negocio en un solo lugar (el servicio); regla de tres antes de abstraer | La misma RN escrita dos veces con diferencias |
| KISS | La solución más simple que preserva las invariantes | Factory, Strategy o Repository genérico sin una segunda implementación |
| YAGNI | Nada "por si acaso" | Capas, genéricos o configuración sin uso actual |

## Cohesión y acoplamiento en Cartio
- Las capas por módulo están en `AGENTS.md`: `routes → controller → service → repository`. Un módulo usa a otro por su servicio, nunca por su repositorio.
- Alta cohesión: lo que cambia junto vive junto (esquema, servicio, tests y reglas de un módulo).
- Bajo acoplamiento: tipos chicos y funciones entre módulos; sin estado global mutable; sin barrels que reexporten todo (crean ciclos).
- Si aparece un ciclo de imports, la división está mal: mové el tipo compartido a `packages/shared` o al módulo de más abajo.

## Cómo partir un archivo grande
Por responsabilidad, no por tamaño:
- Tipos y esquemas → `<module>.schemas.ts` o `packages/shared`.
- Reglas puras → `<module>.rules.ts`, testeadas sin mocks.
- Si el servicio pasa las 400 líneas, partilo por caso de uso dentro del mismo módulo.
