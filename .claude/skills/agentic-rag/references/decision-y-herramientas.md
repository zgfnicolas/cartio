# Decisión y herramientas

## ¿RAG o algo más simple?
| Situación en Cartio | Solución | Por qué |
|---|---|---|
| Precio, disponibilidad, horario, dirección, puntaje | SQL dentro de una herramienta | Exacto y filtrable; un embedding no sabe que "$8.500" es más caro que "$7.000" |
| "Cerca de mí", "en Palermo", "a menos de 1 km" | Filtro PostGIS dentro de la herramienta | Geometría, no semántica |
| "Algo rico y barato", "sin TACC", "para ir con chicos" | Búsqueda semántica sobre productos y reseñas, más filtros | Texto libre con vocabulario variado |
| Nombre exacto ("La Esquina", "milanesa napolitana") | Texto (`tsvector` o `pg_trgm`) o híbrida RRF | Los embeddings fallan con nombres propios (`pgvector-retrieval`) |
| "¿Cuál es el mejor?" | Orden por RN-15 sobre los candidatos | El promedio bayesiano evita que gane un comercio con una sola reseña de 5 |
| Saludos, ayuda de uso, preguntas fuera de tema | Respuesta fija o abstención, sin herramientas | No gasta cuota ni inventa |

## Técnicas, en orden de incorporación
Cada paso se mide con el golden set antes y después. Si no mejora, se revierte.

| # | Técnica | Estado | Disparador para sumarla |
|---|---|---|---|
| 1 | Herramientas SQL + semántica e5 con filtros + RN-15 | Base | — |
| 2 | Validación de ids (RN-30) y abstención | Base | — |
| 3 | Híbrida denso + texto con RRF | Cuando haga falta | Preguntas con nombres propios o platos exactos que fallan en el golden set |
| 4 | Reescribir la pregunta con el historial ("¿y más barato?") | Cuando haga falta | Fallan las preguntas de seguimiento |
| 5 | Descomponer preguntas compuestas | Probablemente nunca | El bucle de herramientas ya permite varias búsquedas |
| 6 | Reranker local | Último recurso | Recall bueno pero orden malo, con memoria disponible en Render medida |
| — | HyDE, RAG correctivo, GraphRAG, multimodal, web | No aplica | Ningún tipo de pregunta de Cartio los necesita |

## Catálogo de herramientas
Son las de `docs/sad.md`. Todas son de solo lectura, sin efectos, con timeout y con los argumentos validados con Zod antes de tocar la base. Los esquemas se convierten a JSON Schema con `z.toJSONSchema()` para declararlos en la llamada a Groq.

```ts
// apps/api/src/modules/ia/ia.herramientas.ts
import { z } from "zod";

export const BuscarPlatos = z.object({
  consulta: z.string().min(2).max(200).describe("Qué quiere comer el cliente, en sus palabras"),
  precioMaximoCentavos: z.number().int().positive().optional(),
  cerca: z.boolean().optional().describe("true si el cliente pidió algo cercano"),
  limite: z.number().int().min(1).max(10).default(5),
});

export const BuscarComercios = z.object({
  consulta: z.string().min(2).max(200).optional(),
  tipo: z.string().max(50).optional().describe("Tipo de comercio del catálogo: parrilla, café, ..."),
  abiertoAhora: z.boolean().optional(),
  cerca: z.boolean().optional(),
  limite: z.number().int().min(1).max(10).default(5),
});

export const BuscarResenas = z.object({
  consulta: z.string().min(2).max(200),
  comercioId: z.uuid().optional(),
  limite: z.number().int().min(1).max(8).default(5),
});

export const VerComercio = z.object({ comercioId: z.uuid() });

export const HERRAMIENTAS = {
  buscar_platos: { esquema: BuscarPlatos, descripcion: "Platos del menú parecidos a lo que pide el cliente, ordenados por puntaje ajustado" },
  buscar_comercios: { esquema: BuscarComercios, descripcion: "Comercios activos por tipo, horario o cercanía" },
  buscar_resenas: { esquema: BuscarResenas, descripcion: "Extractos de reseñas publicadas sobre un tema" },
  ver_comercio: { esquema: VerComercio, descripcion: "Ficha de un comercio: menú disponible, horarios y puntaje" },
} as const;
export type NombreHerramienta = keyof typeof HERRAMIENTAS;
```

### Qué devuelve cada una
Lo mínimo para que el LLM elija y explique, siempre con ids. Datos personales, nunca.

| Herramienta | Devuelve | Filtros obligatorios en la consulta |
|---|---|---|
| `buscar_platos` | `productoId`, `comercioId`, nombre del plato, nombre del comercio, `precioCentavos`, `puntajeAjustado`, `cantidadResenas` | Producto disponible, comercio activo |
| `buscar_comercios` | `comercioId`, nombre, tipo, `puntajeAjustado`, `cantidadResenas`, `abiertoAhora`, distancia redondeada si se pidió cerca | Comercio activo; horario calculado con `TZ_NEGOCIO` (RN-40) |
| `buscar_resenas` | `resenaId`, `comercioId`, extracto acotado (≈ 300 caracteres), puntuación | Reseña publicada, comercio activo; sin el nombre del autor |
| `ver_comercio` | Ficha pública: menú disponible con precios, horarios, puntaje | Comercio activo |

- **La ubicación del cliente** no pasa por el LLM: `cerca: true` le pide a la herramienta que use la ubicación que el navegador mandó en el request (si la mandó). La herramienta devuelve distancias redondeadas, nunca coordenadas.
- **El orden de RN-15** se aplica dentro de la herramienta: candidatos por similitud (o por filtro) y después orden por puntaje ajustado. El criterio queda en el servicio, no en el prompt.
- **Un resultado vacío** se devuelve como `{ "resultados": [] }`, no como error: el modelo tiene que poder abstenerse.
- **Las reseñas**, en un campo `texto` que el prompt declara como contenido de usuarios.
- **Errores de la herramienta** (argumentos inválidos, timeout): un objeto `{ "error": "argumentos_invalidos" }` para que el modelo pueda corregir una vez. Nunca stack ni SQL.

### Dónde viven
El módulo `ia` sigue las capas (ADR 0008):

| Archivo | Qué tiene |
|---|---|
| `ia.routes.ts` | La ruta SSE, `requireAuth`, el límite de RN-31 |
| `ia.controller.ts` | Traduce HTTP ↔ servicio y emite los eventos SSE |
| `ia.service.ts` | El bucle, la validación y el armado de las tarjetas |
| `ia.herramientas.ts` | Esquemas y la implementación de cada herramienta, que llama a servicios de otros módulos (`comercios`, `menu`, `resenas`), nunca a sus repositorios |
| `ia.repository.ts` | Solo lo propio: las consultas vectoriales del índice y el conteo de `consultas_ia` |
