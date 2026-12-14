# Plan: seed de demo grande y realista

Fecha: 2026-12-13 · Issue: #104 (spec #27) · Rama: `feat/104-seed-de-demo` · Estado: Fases 1 a 4 hechas; /evaluate corrido y sus hallazgos medios corregidos (falta el PR)

## Contexto

Hoy el seed carga 1 comercio en CABA y 4 cuentas: no alcanza para probar nada en el entorno de prueba (`cartio-dev`, #205), ni para la demo. Queremos un seed que **se sienta real** y sirva para probar todas las pantallas: listado, "Cerca tuyo", mapa, ficha, caja, métricas del dueño, moderación y el guion (`docs/demo-script.md`).

**Decisiones (2026-12-13):**

| Tema | Decisión |
|---|---|
| Comercios | **Ficticios**, con direcciones y coordenadas **reales** de Corrientes capital. No se inventan reseñas sobre negocios que existen. Sin teléfonos ni redes: un número o una cuenta inventados podrían ser de alguien. |
| Volumen | 30 comercios (6 por tipo); 42 personas: 1 admin, 10 dueños, 6 empleados y 25 clientes; ~300 reseñas. |
| Lugar de la demo | Devlights, Junín 1250 (-27.4678142, -58.8350051, Nominatim). Parrilla El Fogón (B) queda a 43 m y Café Aurora (A), a 87 m: los dos dentro de los 150 m de RN-04. |
| Fotos | Unsplash o Pexels (uso libre) para portadas, platos y reseñas; logos generados y avatares ilustrados (DiceBear, estilos CC0), sin caras reales. En el repo, con `CREDITS.md`. |
| Subida | `npm run db:seed` sube las fotos al bucket `images` si tiene `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`; sin ellas, carga solo los datos. |
| Librerías | Ninguna nueva: catálogos escritos a mano, un generador con semilla fija y `@supabase/storage-js`, que ya está en `apps/api`. |
| Embeddings | Quedan en `NULL`; se suman cuando cierre #99. #104 ya no está bloqueado por #99. |

## Restricciones del modelo

- **Sin triggers:** `score_sum` y `review_count` de comercios y platos los calcula el seed, contando solo reseñas `published` y no borradas (CHECK de `0004`).
- **Imágenes:** la base guarda **rutas** que cumplen `IMAGE_PATH` (`apps/api/src/lib/storage/storage.ts`); otra cosa sale como `null`. La CSP solo deja ver `*.supabase.co`.
- **Visitas:** cada una con su `qr_tokens` usado, del tipo del método (RN-03); quien valida es miembro y no es el cliente (RN-08); una por día de Buenos Aires (RN-02, RN-40).
- **Sellos:** uno por visita (RN-05), vencimiento del programa (RN-06), anulados con la visita (RN-25).
- **Canjes:** solo `delivered` consume los sellos que vencen primero (RN-09); como máximo un pendiente por cliente y comercio (RN-07).
- **Reseñas:**
  - salen de una visita no anulada, una por visita, dentro de los 7 días (RN-10 a RN-12) y editadas dentro de las 48 h (RN-13);
  - el cuerpo tiene entre 80 y 2000 caracteres, con al menos un plato;
  - hasta 3 fotos (RN-17); la respuesta solo la da el dueño (RN-18); una denuncia aceptada oculta la reseña (RN-16).

## Archivos

Todos en `apps/api/src/db/seed/`:

| Archivo | Qué hace |
|---|---|
| `catalog/merchants.ts` | 30 comercios con dirección real, horarios, programa de sellos, recompensas, portada, "calidad" y equipo |
| `catalog/menus.ts` | 18 plantillas de menú por estilo de cocina, con precios de 2026 |
| `catalog/people.ts` | 42 personas, incluidas Ana, Bruno y Carla, con un perfil de actividad cada una |
| `catalog/reviews.ts` | Fragmentos de reseña por tipo y puntaje, frases de los platos fuertes, respuestas, denuncias y preguntas al asistente |
| `random.ts`, `ids.ts` | Generador con semilla fija; UUID deterministas desde un nombre |
| `generate.ts` | Arma las filas respetando las reglas |
| `verify.ts` | Invariantes al final de la transacción |
| `run-seed.ts` | Vacía y carga en una transacción |
| `images.ts` | Sube las fotos al bucket |
| `index.ts` | CLI |

Además:
- `assets/`: las fotos y `CREDITS.md`;
- `apps/api/test/integration/seed.test.ts`.

## Fases

### Fase 1 · Ticket y catálogos ✅
- [x] #104 actualizado con los criterios nuevos; quitada la dependencia de #99
- [x] Coordenadas verificadas con Nominatim: 29 con numeración exacta. La Costanera no tiene numeración en OpenStreetMap, así que va como "s/n", con un punto sobre la avenida
- [x] `catalog/merchants.ts`, `menus.ts`, `people.ts` y `reviews.ts`
- [x] Chequeo de consistencia:
  - las recompensas apuntan a platos de su plantilla;
  - el equipo existe y el admin no es miembro (RN-27);
  - los slugs son válidos y hay 6 comercios por tipo;
  - 3 comercios "Nuevo": Frutos del Iberá, La Hamburguesería del Barrio y Pan Ñandé
- [x] **Revisión:** nombres, direcciones, menús y tono de las reseñas

### Fase 2 · Generador, verificación y tests (sin imágenes) ✅
- [x] Generador puro y determinista (`generate*.ts`), en cuatro partes: catálogo, actividad (visitas, tokens, sellos y canjes), reseñas y moderación, y el armado final con los agregados
- [x] `verify.ts`: 37 verificaciones (28 al principio) que corren dentro de la transacción antes de confirmar (RN-01 a RN-27 que solo cumple el servicio, los agregados sin trigger y el guion). Si una falla, el seed revierte y no deja nada a medias
- [x] `run-seed.ts` (vacía, inserta por tandas de 500 y verifica) e `index.ts` refactorizado. `ADMIN_SEED_PASSWORD` es obligatoria y distinta en una base remota; en local cae en la de demo
- [x] Tests unitarios (69): `random`, `ids` y cada regla sobre los datos generados, incluida la corrida a cualquier hora del día (de madrugada las visitas de hoy cruzan la medianoche)
- [x] `test/integration/seed.test.ts`: carga, idempotencia, distancia a Devlights con `ST_DWithin`, "Cerca tuyo", rutas de imagen y recarga a cualquier hora
- [x] Test de integración en verde (7 de 7) sobre PostgreSQL 17 real con las migraciones del repo. `npm run db:seed` contra la base local de Docker queda como prueba opcional: necesita `docker compose up -d`, `db:migrate` y `DEMO_SEED_PASSWORD` cargada en el `.env` de la API

**Números reales** (con `now` = 2026-12-13): 30 comercios, 42 personas, 280 platos, 35 recompensas, 1.071 visitas con sus sellos, 49 canjes, 367 reseñas (358 publicadas, 3 ocultas, 6 borradas), 58 fotos de reseñas, 69 respuestas, 12 denuncias y 121 favoritos. Las **381 imágenes** que hay que subir son más que las ~150 previstas, porque cada plato con foto guarda su propia copia en el bucket (ruta propia por plato, como en la app): unos 30–40 MB.

**Robustez ante la fecha de la corrida.** Las reseñas cambian con el día (cada visita tiene el suyo), y en el primer intento el asado del comercio B tenía menos de 8 reseñas en 125 de 150 fechas. Ahora el guion es estructural, no azaroso:
- el asado entra en al menos 14 reseñas del comercio B, y A y B tienen un mínimo de reseñas (16 y 22);
- las primeras 5 reseñas con foto elegibles del comercio A llevan foto;
- todo comercio que no es nuevo queda con al menos 6 reseñas, así "Nuevo" (RN-14) es solo de los recién sumados.

Un test recorre 14 fechas repartidas en un año, otro las 24 horas del día, y el de integración recarga a 5 horas distintas.

**Decisiones de implementación**
- Las visitas de cada comercio llegan a un mínimo proporcional a su popularidad (`MIN_VISITS_PER_POPULARITY`): el azar puro dejaba comercios con 0 reseñas.
- Los 3 comercios "Nuevo" (menos de 30 días) topean en 2 reseñas, así nunca llegan a 3 (RN-14).
- La reseña de una visita anulada siempre se escribe antes de la anulación, y la anulación crea la denuncia automática (RN-25).
- Las fotos de una reseña son las del plato reseñado: el mismo archivo de `assets/menu/`, subido a la ruta de la reseña.
- `assistant_queries.tools_used` queda en `[]`: el módulo del asistente todavía no existe y no conviene inventar su formato.

### Fase 3 · Imágenes
- [x] 31 avatares (DiceBear lorelei, CC0) y 30 logos generados con la paleta de `docs/design.md`
- [x] 102 fotos de Unsplash (API de la app demo, 50 pedidos por hora), en WebP de menos de 2 MB (`MAX_IMAGE_BYTES`). Se eligen por búsqueda de texto, así que se revisan a ojo
- [x] **Revisión** con hoja de contactos: 13 fotos descartadas (plato equivocado, caras reconocibles o un precio en euros) y se rehacen con otra consulta
- [x] Segundo pase de las 13 fotos, revisado con una nueva hoja de contactos, y `CREDITS.md` con el autor y el enlace de cada foto (como piden las reglas de Unsplash). Un test comprueba que cada imagen que pide el seed existe, pesa menos de 2 MB y, si es una foto, tiene su crédito
- Peso de `assets/`: 17 MB (más que los 6 a 8 MB previstos, porque son 102 fotos de 900 a 1.400 px y no ~40)
- [x] `images.ts` y su test, con un cliente de Storage falso (el seed valida todos los archivos antes de vaciar la base y solo sube con `SEED_ALLOW_REMOTE=1`)

### Fase 4 · Aplicar a `cartio-dev` y cerrar
- [x] **Con permiso:** el dueño de las cuentas corrió el seed contra `cartio-dev` (2026-12-13). Primer intento: falló la contraseña de `DATABASE_URL` (`28P01`) **después** de subir 47 MB de fotos y antes de tocar la base. Por eso el seed ahora prueba la conexión antes de subir nada. Segundo intento: 393 fotos subidas, las 28 verificaciones en verde y estos conteos: 42 usuarios, 30 comercios, 280 platos, 35 recompensas, 1.070 visitas y sellos, 51 canjes, 392 reseñas (77 fotos de reseñas), 86 respuestas, 14 denuncias, 120 favoritos
- [x] Verificación en `cartio-dev.vercel.app`: listado con logos y "Abierto ahora", ficha de Café Aurora con portada, menú con fotos, horarios de 24 h y 24 reseñas (4,3)
- [ ] Pendiente de la persona que lo corre: login de Ana, Bruno y Carla, "Cerca tuyo" desde Junín 1250 (necesita ubicación real) y métricas de Carla
- [x] Docs: `docs/deployment.md` › Seed, `CHANGELOG.md`. `apps/api/.env.example` ya tenía las variables. `docs/demo-script.md` coincide con los datos y no cambia
- [x] `npm test` con Docker (API 702, web 942 y shared 69), lint, typecheck y formato en verde
- [x] `/evaluate` (6 agentes, sin hallazgos altos, 11 medios): corregidos todos
  - **Guardias** en `seed-config.ts` (función pura, con 19 casos de test): contra una base remota, además de `SEED_ALLOW_REMOTE=1` hace falta `SEED_CONFIRM_TARGET` con el destino; se rechaza `NODE_ENV=production` y `?host=` en la URL; las fotos solo se suben si la base es remota y el proyecto de Storage es el de la base
  - **Verificación** en `verify.ts`: de 28 a 37 checks (RN-03 uso del token, RN-08 entrega y reseñas, RN-09 orden de vencimiento, RN-22 y RN-27 en todas las tablas de cliente, RN-25 anulación completa)
  - **Tests de integración** (19): cargan una vez en `beforeAll`; 9 casos que corrompen una fila y esperan que salte su verificación; rollback si falla la carga; `beforeLoad` que falla no borra nada
  - **Bajas** resueltas: casts de `images.ts`, `hashPassword` de la app, `sleep` inyectable, bucles de los tests con guardia de no vacío, bordes de `random`
  - **Reseñas por encima de ~300:** es a propósito (hay un mínimo por comercio para que "Nuevo" y los puntajes no cambien con la fecha de la corrida)
- [ ] Commit, push y PR con `Closes #104` (con confirmación). Pendiente aparte: alinear el spec #27 (15 comercios, ~200 reseñas) con el ticket
