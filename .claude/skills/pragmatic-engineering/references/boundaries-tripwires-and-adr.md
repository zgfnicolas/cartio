# Fronteras, tripwires, ADR y revisión

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

## Validar en la frontera, confiar adentro
"Parse, don't validate": la ruta convierte el input en un tipo que ya cumple las reglas. El servicio confía en ese tipo.

```ts
// packages/shared — el esquema vive una sola vez y lo usan la web y la API
export const RequestRedemption = z.object({
  rewardId: z.uuid(),
});
export type RequestRedemption = z.infer<typeof RequestRedemption>;

// En la ruta: falla rápido con 400/422 en formato RFC 9457 (middleware único)
// En el servicio: sin revalidar; las reglas de negocio sí son errores de dominio
if (!picked.ok) throw new ConflictError("Todavía no tenés los sellos para esta recompensa");

// Lo "imposible" es un bug visible
type RedemptionStatus = "pending" | "delivered" | "expired";
export function label(e: RedemptionStatus): string {
  switch (e) {
    case "pending": return "Pendiente";
    case "delivered": return "Entregado";
    case "expired": return "Vencido";
    default: { const nunca: never = e; throw new Error(`estado imposible: ${String(nunca)}`); }
  }
}
```

```ts
// ✗ Sobre-defensa: cada función "rescata" lo que el tipo ya garantiza y esconde datos corruptos
function totalMal(items?: { price?: number | string; count?: number }[] | null): number {
  if (!items || !Array.isArray(items)) return 0;
  return items.reduce((s, i) => s + (Number(i?.price) || 0) * (Number(i?.count) || 1), 0);
}

// ✓ Tipo estricto desde la frontera: un dato corrupto falla en el borde, no se convierte en 0
function total(items: readonly { priceCents: number; count: number }[]): number {
  return items.reduce((s, i) => s + i.priceCents * i.count, 0);
}
```

## Tripwire: medir antes de programar
Para un caso raro, detectable y reversible: no se "maneja", se registra con dueño y fecha. Sin servicios de métricas, la señal es un log con evento propio que se busca en los logs de Render.

```ts
// Ejemplo (no existe en el repo): apps/api/src/lib/tripwire.ts
import { logger } from "./logger.js";

export const TRIPWIRES = {
  merchant_without_hours: {
    owner: "Back 2",
    reviewBy: "2026-12-20",
    ifSeen: "exigir al menos un horario al publicar el comercio",
  },
} as const satisfies Record<string, { owner: string; reviewBy: string; ifSeen: string }>;

export function tripwire(case: keyof typeof TRIPWIRES, requestContext: Record<string, unknown> = {}): void {
  logger.warn({ event: "tripwire", case, owner: TRIPWIRES[case].owner, ...requestContext }, "caso diferido observado");
}
```
```ts
// tripwire.test.ts — un tripwire vencido hace fallar el CI
it("no hay tripwires vencidos", () => {
  const today = new Date().toISOString().slice(0, 10);
  const expired = Object.entries(TRIPWIRES).filter(([, t]) => t.reviewBy < today).map(([k]) => k);
  expect(expired).toEqual([]);
});
```
- El contexto no lleva datos personales: IDs, nunca emails ni ubicaciones.
- Al vencer: si nunca apareció, se borra y se anota "ignorado a propósito"; si apareció, se programa con los casos reales.
- Si el caso es crítico, no es un tripwire: es "cubrir".

## Arreglo manual más barato que automatizar
Solo si se cumplen todas:
- se detecta solo (tripwire o test), no por un reclamo;
- hay un script revisado, idempotente, con dry-run por defecto y dentro de una transacción;
- queda registro de quién lo corrió y qué cambió;
- si se usa más de dos veces, se automatiza o se arregla la causa.

```ts
// Ejemplo (no existe en el repo): apps/api/scripts/expire-redemptions.ts — dry-run salvo con --aplicar
import { and, eq, lt, TransactionRollbackError } from "drizzle-orm";
import { db } from "../src/db/client.js";
import { redemptions } from "../src/db/schema/index.js";

const apply = process.argv.includes("--aplicar");

try {
  await db.transaction(async (tx) => {
    const affected = await tx
      .select({ id: redemptions.id })
      .from(redemptions)
      .where(and(eq(redemptions.status, "pending"), lt(redemptions.expiresAt, new Date())))
      .for("update");
    console.log(JSON.stringify({ affected: affected.map((c) => c.id), apply }));
    if (!apply) tx.rollback();   // lanza TransactionRollbackError: el dry-run no cambia nada
    // ... UPDATE de esos ids y un registro en la tabla de auditoría, si existe
  });
} catch (e) {
  if (!(e instanceof TransactionRollbackError)) throw e;
} finally {
  await db.$client.end();
}
```
Ejemplo de forma, no de diseño: en Cartio lo que vence se calcula al consultar (docs/sad.md), así que este script solo tendría sentido para corregir datos. Correrlo contra Supabase requiere confirmación.

## ADR de complejidad
Usa la plantilla del repo (`docs/adr/0000-template.md`) y suma tres secciones:
```markdown
# N. <complejidad propuesta, p. ej. "caché en memoria para el listado de comercios">

## Contexto
Problema actual con evidencia: medición, RN o incidente. Nada hipotético.

## Opciones consideradas
1. <la más simple> — por qué no alcanza, con números.
2. <la intermedia> — por qué no alcanza.

## Decisión / Motivos / Consecuencias   (como en la plantilla)

## Puerta de una o dos vías
Qué tan caro es revertir y cómo.

## Criterio de éxito
Qué medición tiene que mejorar y cuánto.

## Plan de salida y fecha de revisión
Cómo se quita si no cumple.
```
Preguntas de revisión: ¿la evidencia es de hoy? ¿Se probó la alternativa simple? ¿El equipo puede mantenerlo después de la entrega? ¿Qué deja de ser posible?

## Señales
**De sobreingeniería:**
- más de 4 o 5 saltos entre archivos para seguir un endpoint simple;
- interfaces o fábricas con una sola implementación y sin frontera ni test;
- configuración o flags que nunca cambiaron;
- código de "manejo" que ningún test ejecuta;
- una dependencia nueva para algo que la plataforma ya hace.

**De sub-ingeniería:**
- el mismo tipo de bug dos veces;
- arreglos manuales frecuentes;
- datos inconsistentes que se descubren tarde;
- cambios chicos que rompen cosas lejanas;
- una RN sin test.

## Frases para PRs
**Para frenar:**
- "¿Qué problema de hoy resuelve? ¿Hay una medición o una RN?"
- "¿Empezamos con la versión simple y un tripwire que avise si pasa X?"
- "Esta interfaz tiene una sola implementación y no está en una frontera: ¿la inlineamos hasta el segundo caso?"
- "¿Este valor cambió alguna vez sin deploy? Entonces es una constante."

**Para defender:**
- "Esto lo puede provocar alguien a propósito y suma sellos: no es un caso borde, es un vector."
- "Si falla, corrompe datos sin que nadie se entere: lo cubrimos con una constraint, que es una línea."
- "Cambiarlo después implica migrar datos: es una puerta de una vía, decidámoslo bien ahora."
- "No es código duplicado, es la misma regla en dos lugares: se va a desincronizar."

## Antipatrones
**Sobreingeniería:**
- abstracciones sin razón;
- tecnología por currículum;
- decisiones "por si acaso" sin disparador;
- capas que solo pasan datos;
- configuración de lo que nunca cambia;
- generalizar al primer caso;
- código de rescate para estados imposibles;
- revalidar lo que el tipo garantiza;
- gold plating;
- parálisis ante casos sin adversario ni daño.

**Sub-ingeniería:**
- tratar como absurdo un caso que alguien puede provocar;
- operaciones reintentables sin idempotencia;
- constraints faltantes "porque la app valida";
- YAGNI aplicado a una puerta de una vía;
- "lo arreglamos a mano" sin detección ni script;
- "lo logueamos" sin dueño ni fecha;
- fail fast en medio de una operación sin transacción;
- duplicar una regla de negocio en nombre de la regla de tres.

## Definition of Done
- Cada complejidad nueva tiene problema, evidencia y, si es significativa, un ADR con plan de salida.
- Los casos de "siempre se cubren" que toca el cambio están cubiertos con la solución simple.
- Cada caso borde discutido tiene veredicto explícito.
- Validación en la frontera; adentro, tipos e invariantes; nada de rescate para lo imposible.
- Tripwires con dueño y fecha, y un test que falla si vencieron.
- Ninguna abstracción, flag ni configuración sin uso real o motivo escrito.
