# Plan de implementación: #275 · Búsqueda híbrida y tolerante a faltas de ortografía

Rama: `feat/275-busqueda-hibrida-del-asistente` desde `origin/develop`. Spec: #274
(17). PR futuro a `develop` con `Closes #275`.

## Objetivo y alcance

El asistente le pasa malos candidatos al modelo, así que falla con preguntas que
tienen respuesta en Cartio. Este ticket arregla la búsqueda de las herramientas
`search_menu_items`, `search_merchants` y `search_reviews`: la relevancia manda y el
puntaje ajustado (RN-15) desempata entre candidatos relevantes. No cambian las
herramientas que ve el modelo, el contrato SSE ni las reglas de negocio.

Fuera de alcance: filtros nuevos e intención de la pregunta (#276), motivos y
validación parcial (#277), conversación (#278), ubicación (#279) y el buscador del
directorio público de comercios.

## Causas

- **Platos** (`menu-assistant.service.ts`): trae los 20 a 40 más parecidos por
  embedding y los ordena **primero por `adjustedScore`**. Con el seed eso es casi todo
  el menú: "milanesa" devuelve los platos mejor puntuados de cualquier tipo.
- **Comercios** (`merchants-assistant.repository.ts`): `ILIKE '%frase entera%'` sobre
  nombre y descripción. Una frase natural no coincide con nada y un nombre mal escrito
  ("fogon") tampoco.
- **Reseñas** (`reviews-assistant.repository.ts`): solo embedding; un nombre de plato
  exacto se pierde.
- **Ortografía:** e5 tolera algo, pero no hay coincidencia por palabras ni por
  trigramas ("milaneza", "hamburgesa", sin tildes).

## Decisiones

- **Medición propia del ticket.** #275 trae una evaluación de la búsqueda sin Groq
  (`npm run eval:search -w apps/api`); #103 mide después la respuesta completa con Groq.
- **Base de datos** (dos migraciones, con permiso explícito antes de generarlas y aplicarlas):
  1. `0005_search_extensions` (`--custom`, lo único que Drizzle no puede generar): extensiones
     `unaccent` y `pg_trgm`, y la función `f_unaccent(text)`. `unaccent` es `STABLE` y no entra
     en una columna generada ni en un índice; la envoltura es `IMMUTABLE` y fija
     `search_path = public, extensions` porque en Supabase las extensiones viven en el esquema
     `extensions` y en local, en `public`;
  2. `0006_search_columns` (generada por `db:generate` desde el esquema): columnas generadas
     `search_tsv` en `menu_items` (nombre A, descripción C), `merchants` (nombre A, descripción C)
     y `reviews` (título A, cuerpo B), con `to_tsvector('spanish', f_unaccent(...))`; índices GIN
     de texto y de trigramas (`gin_trgm_ops` sobre `f_unaccent(lower(name))`). Las `tags` quedan
     afuera: son slugs en inglés y siguen en el embedding.
  - **Sin configuración de texto propia:** se usa `spanish`, que ya trae PostgreSQL. Una
    configuración propia es un objeto más que mantener, y una columna generada no se recalcula si
    cambia el diccionario.
  - Si algún día cambia la expresión de `search_tsv`: migración que crea la columna nueva, copia y
    borra la vieja (expand/contract).
- **Consulta.** Normalización en el servicio (recorta, minúsculas, sin puntuación). El
  texto crudo va al embedding (`query:`); el normalizado, a texto y trigramas. La
  `tsquery` une las palabras con OR (`websearch_to_tsquery` exigiría todas) y
  `ts_rank_cd` premia las que coinciden más. Tres rankings (embedding, texto y
  trigramas, top 40 cada uno) se fusionan con **RRF** (k = 60, por posición). Un
  candidato entra si coincide por texto o trigramas, o si su similitud por embedding
  supera un umbral calibrado con la evaluación. Orden final: RRF; empates por
  `adjustedScore` (RN-15) y por id. "El mejor" sigue reordenando por puntaje en
  `assistant-response.service.ts`.
- **Comercios:** con `query`, texto + trigramas en lugar de `ILIKE`; sin `query`, igual
  que hoy.
- **Riesgo Supabase:** antes de aplicar en `cartio-dev`, una consulta de solo lectura a
  `pg_available_extensions` confirma que `unaccent` y `pg_trgm` están disponibles y en qué
  esquema (la función ya cubre `public` y `extensions`).
- **Orden de despliegue:** migración antes que el código (las columnas generadas no
  rompen el código viejo).

## Fases

Al terminar cada fase me detengo para que se revise.

1. **Evaluación de la búsqueda (línea de base) (hecha).** `apps/api/test/eval/search-queries.ts`
   (set versionado) y `search.eval.ts`; se corre con `vitest.eval.config.ts`, aparte de
   `npm test`. Levanta PostgreSQL con Testcontainers, carga el seed, calcula los
   embeddings con el modelo local y mide Recall@5, precisión@5 y MRR por herramienta y
   por tipo de consulta (simple, plural, tildes, faltas, frase), más cuántas filas
   devuelven las consultas sin datos. La verdad se calcula con una expresión regular
   sobre todo el seed, no con ids.
2. **Migraciones (hecha).** `0005` y `0006` generadas y aplicadas a una base descartable
   por los tests de integración (301 pasaban en esa fase; `admin-merchants` `hu26` falla igual en `develop`
   limpio, es previo). `npm run db:check` en verde. Sin aplicar todavía en `cartio-dev`.
3. **Platos (hecha).** Repositorio y servicio híbridos, RRF y umbral calibrado.
4. **Comercios y reseñas (hecha).** Mismo patrón.
5. **Cierre (en curso).** Evaluación antes y después en este plan y en el PR, docs y `/evaluate` (hecho, con correcciones). Hecho el 2026-12-15: `unaccent` y `pg_trgm` confirmadas y `0005` y `0006` aplicadas en `cartio-dev` y `cartio-prod`. Pendiente: probar el asistente real en dev cuando se despliegue el código.

## Tests

- Unitarios: normalización, `tsquery` con OR, RRF, corte por relevancia, orden por
  relevancia y desempate por puntaje (RN-15).
- Integración (Testcontainers): "milanesas", "Milanésa" y "milaneza" encuentran la
  milanesa; un plato con mejor puntaje pero sin relación no gana; los filtros de
  visibilidad siguen (comercio activo, plato no archivado y disponible, reseña
  publicada y no borrada); una frase natural encuentra el comercio; "fogon" encuentra
  "Parrilla El Fogón"; reseñas por palabra exacta.
- Evaluación: `search.eval.ts` falla si el Recall@5 total baja de 80 %, el MRR de 0,9, las faltas de ortografía de 60 % o si una consulta sin datos devuelve algo. Se corre al tocar umbrales, el armado del texto o el modelo de embeddings.

## Docs

`docs/data_model.md` (columnas `search_tsv`, índices y extensiones), `docs/sad.md`
(búsqueda del asistente), `docs/stack.md` (extensiones a confirmar en Supabase antes de aplicar) y
`CHANGELOG.md`.

## Verificación

- Por fase: `npm run lint:changed`, `npm run typecheck -w apps/api`,
  `npm run test:api:unit`, `npm run test:integration -w apps/api` (Docker) y
  `npm run db:check`.
- Antes del PR: `npm run lint`, `npm run typecheck`, `npm run build`,
  `npm test -w apps/api`, `npm run eval:search -w apps/api` y `/evaluate`.
- En `cartio-dev`, con permiso: aplicar las migraciones, preguntar "¿Dónde hay
  milaneza?", "algo con hamburgesa" y "parrilla fogon", y comparar con hoy.

## Línea de base (antes de los cambios)

Corrida del 15/12/2026 sobre el seed de demo, con el modelo real
(`npm run eval:search -w apps/api -- --disableConsoleIntercept --reporter=dot`, unos 80 s).
31 consultas medibles y 3 sin datos. Recall@5 mide cuántos de los 5 resultados son
relevantes (sobre el máximo posible); MRR, la posición del primer acierto.

| Herramienta | Consultas | Recall@5 | Precisión@5 | MRR |
|---|---|---|---|---|
| Platos | 16 | 28 % | 21 % | 0,32 |
| Comercios | 10 | 20 % | 75 % | 0,20 |
| Reseñas | 5 | 92 % | 92 % | 1,00 |

| Tipo de consulta | Consultas | Recall@5 | Precisión@5 | MRR |
|---|---|---|---|---|
| Simple | 7 | 75 % | 64 % | 0,79 |
| Plural | 3 | 27 % | 27 % | 0,42 |
| Con tildes | 7 | 26 % | 45 % | 0,29 |
| Con faltas | 6 | 7 % | 10 % | 0,08 |
| Frase natural | 8 | 35 % | 40 % | 0,35 |
| **Total** | **31** | **36 %** | **41 %** | **0,39** |

Lo que muestra el detalle:

- **"milanesa", "milanesas", "Milanésa napolitana" y "milaneza": 0 de 5.** Hay 4 milanesas
  en el seed y el primer resultado siempre es "Medialuna de manteca": gana el puntaje, no
  la relevancia. "hamburgesa" tampoco encuentra ninguna de las 9 hamburguesas.
- **Comercios: no devuelve nada** para "fogon", "heladeria costanera", "cafe aurora",
  "burguer taragui", "pizeria" ni para ninguna frase natural. Solo responde si la palabra
  está escrita igual que en el nombre ("parrilla", "sushi").
- **Reseñas ya funcionan** (92 %): la búsqueda por significado alcanza porque el texto es
  largo. El aporte de este ticket ahí es para nombres exactos y faltas de ortografía.
- **Sin datos:** "tacos al pastor" y "tacos" devuelven 5 resultados sin relación cada una;
  hoy no hay umbral de relevancia.

Meta de este ticket: Recall@5 total de 80 % o más, faltas de ortografía de 70 % o más, y
que las consultas sin datos devuelvan 0 a 1 resultados.

## Resultado de la fase 3 (platos)

`menu-assistant.repository.ts` trae tres rankings sobre el mismo conjunto visible (por
significado, por palabras con `search_tsv` y por trigramas del nombre); `menu-assistant.rules.ts`
los fusiona con RRF (`rankCandidates`) y el servicio recorta. Dentro de cada ranking, el puntaje
ajustado (RN-15) desempata; entre candidatos de relevancia distinta no entra.

Calibración (con la evaluación):

- **Similitud por significado:** lo relacionado da 0,84 a 0,89 y el ruido llega a 0,83
  ("tacos al pastor"). Mínimo: **0,85**. Con 0,80 las consultas sin datos seguían devolviendo 5
  platos sin relación.
- **Trigramas:** lo no relacionado da hasta 0,33 y los errores de tipeo reales, 0,40 o más
  ("probolleta" ~ "provoleta" = 0,40). Mínimo: **0,40** (con 0,45 se perdía "probolleta").
  Como el filtro usa `word_similarity(...) >= x` y no el operador `<%`, hoy el planner no usa el
  índice `ix_*_name_trgm`; con cientos de platos no importa. Si el catálogo crece, hay que pasar a
  `<%` con `SET LOCAL pg_trgm.word_similarity_threshold` dentro de una transacción.

| Platos | Antes | Después |
|---|---|---|
| Recall@5 | 28 % | 83 % |
| Precisión@5 | 21 % | 80 % |
| MRR | 0,32 | 0,91 |
| "milanesa", "milanesas", "Milanésa napolitana", "milaneza" | 0 de 5 | 4 de 4 en cada una |
| "tacos al pastor" (sin datos) | 5 resultados | 0 |

Límites que quedan (para #276):

- **"hamburgesa" sigue en 0:** los platos se llaman "Smash clásica" o "Burger jalapeño" y la
  palabra "hamburguesa" solo está en la categoría. La búsqueda no ve la categoría ni el comercio.
- **"empanadas" devuelve 3:** los platos del comercio "Empanadas La Correntina" se llaman "Pollo" o
  "Carne"; el nombre del comercio no se indexa. Sumar categoría y comercio al texto del plato
  (y al embedding) es la mejora que sigue, y necesita volver a calcular los embeddings.
- Las frases largas dependen del significado, y e5 comprime las similitudes: "quiero comer
  pescado" trae 2 de 5 relevantes.

## Resultado de la fase 4 (comercios y reseñas)

- **Comercios:** `ILIKE '%frase entera%'` se reemplazó por dos rankings (palabras con
  `search_tsv` y trigramas del nombre) fusionados con RRF (`merchants-assistant.rules.ts`). Con
  texto manda la relevancia y RN-15 desempata; sin texto sigue ordenando por puntaje, como antes.
  Los filtros (tipo, abierto ahora, cercanía) no cambian.
- **Reseñas:** a la búsqueda por significado se suma la de palabras, fusionadas con RRF
  (`reviews-assistant.rules.ts`). Los vecinos por significado solo entran con similitud de
  **0,86** o más: en reseñas lo no relacionado llega a 0,84 y lo relevante ronda 0,82-0,92, así que
  el significado no separa por sí solo; las palabras exactas las cubre el texto completo.
- **Compartido:** la fusión RRF vive en `src/db/search-ranking.ts` y las piezas de texto en
  `src/db/text-search.ts`; platos, comercios y reseñas usan las mismas.

## Resultado final de la evaluación (fases 3 y 4)

31 consultas medibles y 3 sin datos, mismo seed y mismo modelo que la línea de base.

| Herramienta | Recall@5 antes → después | Precisión@5 | MRR antes → después |
|---|---|---|---|
| Platos | 28 % → **83 %** | 21 % → 80 % | 0,32 → **0,91** |
| Comercios | 20 % → **87 %** | 75 % → 63 % | 0,20 → **1,00** |
| Reseñas | 92 % → 92 % | 92 % → 100 % | 1,00 → 1,00 |

| Tipo de consulta | Recall@5 antes → después | MRR antes → después |
|---|---|---|
| Simple | 75 % → 94 % | 0,79 → 1,00 |
| Plural | 27 % → 80 % | 0,42 → 1,00 |
| Con tildes | 26 % → 100 % | 0,29 → 1,00 |
| Con faltas | 7 % → 68 % | 0,08 → 0,83 |
| Frase natural | 35 % → 80 % | 0,35 → 0,94 |
| **Total** | **36 % → 85 %** | **0,39 → 0,95** |

Las tres consultas sin datos ("tacos al pastor", "restaurante coreano", "tacos") devuelven 0
resultados (antes, 5, 0 y 5).

Contra la meta del ticket:

- Recall@5 total de 80 % o más: **85 %, cumplida**.
- Sin datos con 0 a 1 resultados: **0, cumplida**.
- Faltas de ortografía de 70 % o más: **68 %, a 2 puntos**. Lo que falta es "hamburgesa" (los
  platos se llaman "Smash clásica"; la palabra solo está en la categoría) y "pizeria", que
  encuentra "Pizzería Horno de Barro" pero no "Al Paso Pizza y Empanadas".

La precisión de comercios baja (75 % → 63 %) porque ahora devuelve más resultados (antes
devolvía 0 en 7 de 10 consultas, y precisión solo se mide cuando devuelve algo); se resuelve con
la categoría y el comercio en el texto de los platos (ver "Límites que quedan" de la fase 3).

**Decisión pendiente de aceptar:** "hamburgesa" y el criterio de faltas de ortografía sobre categorías y comercios se mueven a #276 (sumar la categoría y el comercio al texto y al embedding de los platos, con recálculo de embeddings), porque exige una migración y un backfill en cada entorno. Debe quedar escrito en el issue #275 y en el PR.

Tests: 633 unitarios y 329 de integración pasan. Falla `admin-merchants` › `hu26`, que también
falla en `develop` limpio (previo a este ticket).
