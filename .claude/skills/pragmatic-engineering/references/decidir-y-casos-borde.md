# Decidir y casos borde

## Principios, bien aplicados
| Principio | Qué dice | Cuándo no aplica |
|---|---|---|
| YAGNI | No construir funcionalidad ni generalidad especulativa | Decisiones de una vía, seguridad, integridad, y lo que abarata el cambio (tests, módulos claros) |
| KISS | Preferir lo simple | "Simple" no es "sin manejo de errores en la frontera" ni "sin tests" |
| Complejidad esencial vs accidental | La del problema no se elimina; la que elegimos nosotros, sí | Las reglas de Cartio (día de negocio, sellos que vencen, canje con los sellos más viejos) son esenciales: el código las refleja |
| Regla de tres | Abstraer recién al tercer caso real | Una regla de negocio se centraliza desde el primer duplicado (por ejemplo, el cálculo del día de Argentina) |
| Abstracción equivocada | Duplicar es más barato que una mala abstracción | Si ya existe una mala: reintroducir la duplicación y volver a extraer |
| Tecnología aburrida | Pocas tecnologías nuevas, solo donde diferencian | Cuando lo maduro no cumple un requisito medido |
| Fail fast | Fallar temprano y visible | En medio de una operación de varios pasos: ahí va una transacción, no un `throw` que deja estado a medias |

## Puertas de una y dos vías en Cartio
| Dos vías (decidir simple y rápido) | Una vía (diseñar ahora) |
|---|---|
| Carpetas dentro de un módulo, nombres internos | Modelo de datos persistido, PK UUID y constraints de las RN |
| Caché en memoria, un índice más, un timeout | Contrato OpenAPI que consume la web (y cualquier link compartido, como el slug de un comercio) |
| Sumar un orquestador al monorepo después | Representación de dinero (centavos), instantes (`timestamptz`) y día de negocio (RN-40) |
| Librería de un componente de UI | Modelo de permisos: roles globales y membresías por comercio |
| Textos y estilos | Tokens: un solo uso, vencimiento y hash (RN-03, refresh tokens) |
| Configuración de despliegue | Qué datos personales se guardan, cuánto tiempo y cómo se borran |

**Último momento responsable:** decidir lo más tarde posible, pero antes de que no decidir cierre opciones. Por ejemplo, el formato de los IDs antes de tener datos de demo compartidos.

## Cuándo la complejidad sí se justifica
- Una regla del PRD o de `docs/business_rules.md` que la solución simple no cumple.
- Una medición: una query lenta con `EXPLAIN`, un p95 alto en los logs, la memoria de Render al límite.
- Un incidente que se repitió (el mismo tipo de bug dos veces).
- Un costo de falla alto: sellos falsificados, canje doble, datos de otro usuario.
- Un límite de un servicio gratuito alcanzado de verdad (cuota de Groq, conexiones de Supabase).

## Matriz de casos borde
Para cada "¿y qué pasa si…?":

| Eje | Pregunta | Señal para cubrirlo |
|---|---|---|
| Origen | ¿Lo pide una RN, pasó en una prueba o es una hipótesis? | RN o incidente |
| Adversario | ¿Alguien puede provocarlo a propósito? | Sí → tratarlo como probable |
| Impacto | ¿Qué se pierde? ¿Sellos, canjes, datos, seguridad, o un reintento del usuario? | Sellos, canjes, datos, seguridad |
| Reversibilidad | ¿Se puede deshacer el daño? | No |
| Detectabilidad | ¿Nos enteramos cuando pasa? | Falla silenciosa (un sello de más que nadie ve) |
| Alcance | ¿Un usuario o todos? | Muchos, o datos compartidos |
| Costo de cubrirlo | ¿Cuántas líneas y tests? | Barato (un UNIQUE, un CHECK, un 409) → casi siempre se cubre |

| Veredicto | Cuándo | Cómo |
|---|---|---|
| Cubrir en código | Adversario con daño, sellos/canjes/datos, irreversible, silencioso, o barato | Constraint, validación en la frontera, transacción, idempotencia |
| Rechazar (fail fast) | Dato inválido o estado inesperado que se puede rechazar sin daño | Error de dominio → 400/409/422 + log `info` |
| Tripwire | Raro, detectable, reversible y con daño acotado | Log con evento propio, registro con dueño y fecha (ver la otra referencia) |
| Ignorar y documentar | Imposible por construcción o absurdo, sin adversario ni daño | Una línea en el ADR o un comentario; nada de código |

```ts
// La decisión como función: deja explícito qué eje decidió
type Veredicto = "cubrir" | "rechazar" | "tripwire" | "ignorar";

type CasoBorde = Readonly<{
  adversario: boolean;      // ¿se puede provocar a propósito?
  impactoCritico: boolean;  // sellos, canjes, datos personales, seguridad
  irreversible: boolean;
  silencioso: boolean;
  baratoDeCubrir: boolean;  // un UNIQUE, un CHECK, un 409
  rechazable: boolean;      // ¿se puede rechazar sin daño?
  plausible: boolean;       // ¿puede pasar con uso normal?
}>;

export function triage(c: CasoBorde): [Veredicto, string] {
  if (c.adversario && (c.impactoCritico || c.irreversible)) return ["cubrir", "provocable con daño serio"];
  if (c.impactoCritico && (c.irreversible || c.silencioso)) return ["cubrir", "daño crítico irreversible o silencioso"];
  if (c.baratoDeCubrir && (c.plausible || c.adversario)) return ["cubrir", "cubrirlo cuesta menos que discutirlo"];
  if (c.rechazable) return ["rechazar", "rechazar es seguro y simple"];
  if (c.plausible) return ["tripwire", "raro pero posible: medir antes de programar"];
  return ["ignorar", "imposible por construcción o sin daño"];
}
// Doble toque en "Canjear": adversario, crítico, barato → cubrir
```

## Siempre se cubren (parecen raros, no lo son)
| Caso en Cartio | Solución simple |
|---|---|
| Doble toque en "Canjear" o reintento de red | `Idempotency-Key` o constraint natural + `23505` → resultado previo (`api-engineering`) |
| Escanear dos veces el mismo QR, o dos escaneos simultáneos (RN-03) | `UPDATE ... WHERE usado_en IS NULL RETURNING`: uno solo gana |
| Segunda visita el mismo día (RN-02) | `UNIQUE (cliente_id, comercio_id, fecha_local)` |
| Medianoche y día de Argentina (RN-40) | `fecha_local` calculada con `TZ_NEGOCIO` y test con reloj fijo |
| Dos canjes a la vez con los mismos sellos (RN-09) | `FOR UPDATE` en orden y transacción corta |
| Pedir la visita, el canje o la reseña de otro por su ID | Autorización por objeto → 404 |
| Reseña sin visita o dos por visita (RN-10, RN-11) | FK a la visita + `UNIQUE (visita_id)` |
| El asistente responde con algo que no está en la base (RN-30) | Herramientas de solo lectura y respuesta "no encontré" probada |
| Groq o Supabase lentos o caídos | Timeout + error claro; reintento solo si es idempotente |
| Input vacío, enorme o malformado | Zod con límites de tamaño en la frontera |
| Acentos, mayúsculas y emojis en búsquedas y nombres | UTF-8 de punta a punta; normalizar para comparar |
| Listas vacías, primera y última página | Tests de borde de la paginación keyset |
| Borrar algo referenciado | FK con `restrict` por defecto (`db.md`) |
| Ubicación ausente o rechazada | La app funciona sin ella; RN-04 rechaza con un mensaje claro |

## Absurdos típicos en Cartio (no programar; a lo sumo documentar)
| Caso | Por qué no |
|---|---|
| "¿Y si cambiamos de base?" | PostgreSQL con PostGIS y pgvector es una decisión tomada (ADR 0002) |
| "¿Y si hay un millón de comercios?" con 15 en la demo | La arquitectura se revisa con disparadores medidos (`system-design`) |
| Redis, colas o microservicios "para escalar" | Ningún requisito lo pide; el plan gratuito no los tiene |
| Revalidar en cada función lo que Zod ya garantizó | Doble trabajo: la frontera ya lo hizo |
| Rescatar un `enum` fuera de rango en código propio | Si pasa, es un bug y tiene que verse |
| Hacer configurable por JSON algo que nunca cambió sin deploy | Constante en el código; si empieza a cambiar seguido, recién ahí configuración |
| Soportar navegadores o idiomas que nadie usa | Primero los datos de uso real: Chrome Android y Safari iOS |
| Reloj del servidor que vuelve atrás, corte de luz entre dos líneas | Lo cubren PostgreSQL (ACID) y la plataforma, no la app |
