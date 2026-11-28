# SEO técnico en una SPA

## Qué controla cada herramienta
| Herramienta | Controla | No controla |
|---|---|---|
| `robots.txt` | Si el bot rastrea | La indexación (una URL bloqueada puede indexarse sin contenido) ni la privacidad |
| `<meta name="robots" content="noindex">` / `X-Robots-Tag` | Si se indexa | El rastreo; solo funciona si el bot puede leer la página |
| Autenticación | El acceso | — |
| `<link rel="canonical">` | Cuál URL representa a un grupo de duplicados | El rastreo |

## Estado actual (CSR)
- **Rutas privadas** (`/stamps`, `/redemptions`, `/account`, `/caja`, `/admin`): protegidas por login; además, `noindex` y fuera del sitemap.
- **Vistas previas de Vercel:** header `X-Robots-Tag: noindex` en los entornos que no son producción. Proponelo en `vercel.json`, que es configuración de despliegue y requiere confirmación.
- **404:** Vercel sirve `index.html` para toda ruta (rewrite de SPA), así que el status siempre es 200. La pantalla 404 de React Router tiene que ser útil (buscar, ir al listado) y llevar `noindex`. Un 404 real con status hace falta solo si se indexan páginas, y depende de la decisión de abajo.
- **`<title>` y meta description** por pantalla, desde el cliente (Google los lee si renderiza). Las previews de WhatsApp y redes **no** los ven.
- **`robots.txt`** en `apps/web/public/`: permite lo público, bloquea `/api/` y referencia el sitemap si existe. Nunca bloquees una URL cuyo `noindex` tiene que leer el bot.

## La decisión pendiente: ¿se indexan las fichas?
Pregunta de producto: ¿la ficha de un comercio tiene que aparecer en Google, o alcanza con compartir el link? Opciones para un ADR:

| Opción | Qué resuelve | Costo |
|---|---|---|
| Quedarse en CSR | Nada nuevo; Google puede renderizar JS, sin garantías | Previews sin título ni imagen propios |
| Meta tags dinámicos con una función de Vercel en la ruta `/merchants/:slug` | Previews correctas al compartir; HTML inicial con título, description, `og:image` y canonical | Una función que consulta la API (y la API puede estar dormida) |
| Prerender en el build de las fichas | HTML completo, rápido y cacheable | Hay que regenerar cuando cambia un comercio |
| SSR (cambiar de framework) | Todo | Reescritura: fuera de alcance para el curso |

Hasta que haya decisión, no implementes ninguna y avisá cuando un pedido dependa de esto.

## Metadata y Open Graph (para lo que se comparta)
- `<title>`: "Café Martínez · cartio"; único y descriptivo, sin largo fijo.
- `meta description`: resumen útil ("Café de especialidad en Palermo. Menú, reseñas verificadas y cartón de sellos").
- Open Graph: `og:title`, `og:description`, `og:url` (canónica), `og:type`, `og:image` absoluta (≈1200×630) con `og:image:alt`; `twitter:card="summary_large_image"`.
- Sin `meta keywords`.
- Datos estructurados (`LocalBusiness`, `Menu`, `AggregateRating`) solo con datos visibles y verdaderos, y solo si el HTML inicial los trae (depende de la decisión). `AggregateRating` solo con reseñas reales y verificadas (RN-10).

## URLs y slugs
- Minúsculas, con guiones, estables, descriptivas: `/merchants/cafe-martinez-palermo`.
- Parámetros solo para estado real (`?view=map`, `?type=cafeteria`); el canonical no lleva parámetros de filtro.
- Si las fichas usan slug:
  - el slug no es la PK (el id sigue siendo UUID);
  - se propone a partir del nombre y una persona lo confirma (en español, "año" queda "ano");
  - no cambia cuando se edita el nombre;
  - cambiarlo deja un redirect: hace falta una tabla de historial, y eso es una migración con confirmación.
- Unicidad garantizada por la base (índice único y reintento con sufijo), nunca "consultar y después insertar".

## Búsqueda con IA y crawlers
Para Google, AI Overviews usa el mismo índice: no hace falta `llms.txt` ni nada especial. Bloquear crawlers de entrenamiento de terceros en `robots.txt` es una decisión de producto documentada.

## Antipatrones
`div` con `onClick` · `<button>` que navega · headings por tamaño · varios `h1` · `aria-label` distinto del texto visible · `aria-hidden` sobre algo con foco · ARIA tapando HTML incorrecto · live region montada con el mensaje · foco tapado por el header · color como única señal · placeholder como etiqueta · `tabIndex` positivo · overlays de accesibilidad · imágenes informativas sin `alt` · `alt` relleno de keywords · título que no cambia entre rutas · foco que se queda en el link viejo después de navegar · `robots.txt` como privacidad · `noindex` detrás de un `Disallow` · vistas previas indexables · sitemap con rutas privadas · slug como PK · slug que cambia con el nombre · schema con datos que no se ven · implementar SSR o prerender sin la decisión.

## Definition of Done (pantalla pública)
**HTML y accesibilidad**
- `lang="es-AR"`, landmarks y skip link.
- Un `h1`; enlaces y botones correctos; título y foco en cada cambio de ruta.
- La tabla de WCAG cubierta; probado con teclado y con un lector de pantalla del celular.

**Indexación**
- Decisión explícita de si la ruta se indexa; privado protegido por login y con `noindex`.
- Vistas previas no indexables; 404 útil.
- `<title>` y description por pantalla; Open Graph donde se comparte (sujeto a la decisión pendiente).
