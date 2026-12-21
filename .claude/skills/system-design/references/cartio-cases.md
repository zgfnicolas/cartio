# Casos de Cartio

Cada caso sigue el método: requisitos, puntos difíciles y fallos. Las reglas citadas están en `docs/business_rules.md` y la decisión de fondo, en el ADR indicado.

## QR rotativo de un solo uso (ADR 0007, RN-01 a RN-04)
- **Requisito:** un sello se suma por uno de los dos caminos de RN-01: el empleado escanea el QR del cliente, o el cliente escanea el QR del comercio en el Modo caja (`POST /merchants/:merchantId/visits` y `.../visits/scan`). El token del QR vence a los 60 s. El celular nunca suma sellos por su cuenta.
- **Diseño:** el servidor emite un token firmado (ADR 0007, `QR_TOKEN_SECRET`) que vence a los 60 s, registra su id para poder consumirlo una sola vez y devuelve el QR. El cliente manda el token, su ubicación y el `Idempotency-Key`. En una transacción, la API:
  1. consume el token con `UPDATE ... WHERE used_at IS NULL AND expires_at > now() RETURNING`;
  2. verifica la geocerca;
  3. inserta la visita con la constraint del día;
  4. suma el sello.
- **Puntos difíciles:**
  - dos escaneos simultáneos: gana uno solo, por el `UPDATE` condicional;
  - el reintento del cliente: idempotencia;
  - la medianoche de Argentina: RN-40.
- **Fallos:**
  - la base cae: no se suma nada y se muestra "reintentá";
  - la precisión del GPS es peor que 100 m: se rechaza con "Activá la ubicación precisa" y se ofrece el QR del cliente (RN-04).
- **Descartado:** QR fijo impreso (no prueba la compra) y validar en el celular (falsificable).

## Asistente con búsqueda semántica (ADR 0006 y 0015, RN-30, RN-15, RN-42)
- **Requisito:** el cliente pregunta en lenguaje natural y recibe comercios, platos y reseñas reales del sistema, nunca inventados.
- **Diseño:** hoy Groq (el spec 19 migra a AI SDK con cadena de proveedores, ADR 0015) con herramientas de solo lectura (`search_menu_items`, `search_merchants`, `search_reviews`, `get_merchant`). Embeddings locales con el prefijo `query: `, búsqueda en pgvector con filtros (activo, disponible, publicada) y orden final por puntaje bayesiano. La respuesta va por SSE.
- **Puntos difíciles:**
  - latencia de Groq: presupuesto de tiempo y timeout;
  - CPU de los embeddings: cola en el proceso con concurrencia 1 y hasta 100 pendientes (sin worker aparte);
  - datos personales: a Groq y a los embeddings llega solo texto anonimizado (RN-42);
  - inyección en el texto de las reseñas: se trata como dato;
  - cuota gratuita: 20 consultas con respuesta por día de negocio, 40 pedidos completados contando repreguntas (RN-31) y un tope de tokens del servidor (`ASSISTANT_DAILY_TOKEN_LIMIT`); el breaker es destino (#324).
- **Fallos:**
  - Groq cae: mensaje claro, el resto de la app sigue;
  - no hay resultados: "no encontré", nunca un comercio inventado.
- **Descartado:** embeddings de un proveedor pago y un servicio de búsqueda dedicado.

## Cerca tuyo y mapa (RN-04, PostGIS)
- **Requisito:** listar comercios cerca o dentro del área visible del mapa, con filtros.
- **Diseño:**
  - cerca tuyo: KNN con `<->`;
  - viewport: `&&` contra un envelope;
  - distancias en metros: cast a `geography`, con el índice de expresión de `db.md`.

  La ubicación del cliente se usa en el request y no se guarda.
- **Puntos difíciles:** que la consulta use el índice (`EXPLAIN`) y el orden de ejes lon/lat (`postgis-spatial-engineering`).
- **Fallos:** sin ubicación, la lista funciona con orden por puntaje; sin tiles del mapa, queda la lista.

## Fotos de reseñas (Supabase Storage)
- **Requisito:** el cliente adjunta una foto a su reseña.
- **Diseño:**
  1. la API valida que el cliente puede reseñar esa visita (RN-10) y firma una URL de subida con tipo y tamaño limitados;
  2. el navegador sube directo a Storage;
  3. la reseña guarda la ruta.

  La API no recibe los bytes, lo que ahorra la memoria de Render.
- **Puntos difíciles:** que la foto no se pueda listar ni sobrescribir desde afuera, el tipo y el tamaño, y las fotos huérfanas si el usuario abandona.
- **Fallos:** si Storage falla, la reseña se publica sin foto o se ofrece reintentar; el texto no se pierde.

## Canje con los sellos que vencen antes (RN-06, RN-07, RN-09)
- **Requisito:** el cliente pide una recompensa; se descuentan los sellos vigentes que vencen antes y se genera un código válido por 15 minutos que el empleado entrega.
- **Diseño:** una transacción con `FOR UPDATE` sobre los sellos vigentes del cliente en ese comercio, ordenados por antigüedad. Para el código: un canje pendiente con vencimiento. Lo que vence se calcula al consultar, sin jobs (`layered-architecture` tiene el servicio de ejemplo).
- **Puntos difíciles:** dos pedidos simultáneos (los locks en orden) y el doble toque (idempotencia).
- **Fallos:** si la base cae a mitad de camino, la transacción se revierte entera: no queda un canje sin sellos ni sellos consumidos sin canje.

## Antipatrones
- Diseñar sin números, o elegir la tecnología antes que el patrón de acceso.
- Decisiones sin trade-off nombrado.
- Arquitectura de etapa 4 para la demo.
- "SQL no escala": a esta escala, PostgreSQL sobra.
- Cadenas de dependencias secundarias en el camino de un flujo crítico.
- Mandar un correo dentro de la transacción.
- Estado en memoria de la API que importa (se pierde cuando Render duerme).
- Autorización solo en el front.
- Llamadas sin timeout y reintentos sin tope.
- Validar en el celular lo que decide una RN.
- Guardar la ubicación del cliente sin necesidad.
- Subir archivos a través de la API.
- Una pieza nueva de infraestructura sin ADR.

## Definition of Done
- Requisitos con números (aunque sean supuestos) y fuera de alcance escritos.
- Estimación con la cuenta visible y los límites de los planes gratuitos identificados.
- API, modelo con las constraints de las RN, diagrama y puntos difíciles resueltos.
- Qué pasa si cae cada dependencia, y ningún flujo crítico depende de una secundaria.
- Consistencia declarada por operación.
- ADR con el trade-off y la señal que reabre la decisión; `docs/sad.md` actualizado si cambió la arquitectura.
