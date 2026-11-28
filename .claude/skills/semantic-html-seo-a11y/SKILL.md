---
name: semantic-html-seo-a11y
description: HTML semántico, accesibilidad WCAG 2.2 AA y SEO técnico para la PWA de Cartio (SPA con Vite y React Router en Vercel) — landmarks y headings, un h1 por pantalla, enlaces vs botones, formularios accesibles, componentes interactivos según los patrones ARIA (diálogos, hojas, tabs Lista/Mapa, chips), live regions, título y foco en cada cambio de ruta, imágenes con alt según su función, 404 real y rutas privadas no indexables, metadata y Open Graph para compartir la ficha de un comercio, slugs y URLs estables, y la decisión pendiente sobre indexar las páginas públicas. Usala siempre que crees o revises una pantalla, una ruta, un formulario, un componente interactivo, una imagen o la configuración de indexación, aunque el pedido solo diga "accesible", "lector de pantalla", "SEO", "aparecer en Google" o "compartir el link".
---

# HTML semántico, accesibilidad y SEO

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `.agents/rules/web.md`, `docs/design.md` o `docs/adr/`, mandan esos.

**Prioridades:** correctitud → accesibilidad → contenido → indexabilidad → UX → performance. Ninguna práctica garantiza indexación ni posiciones: hace la página elegible y comprensible.

## 0. Contexto
- **Rendering:** la web es una SPA que se renderiza en el navegador (CSR). El HTML inicial que reciben los buscadores es el `index.html` de Vite. Todo lo que se diga acá sobre SEO parte de esa realidad.
- **Público y privado:** el listado, las fichas de comercio y el menú son públicos; cartones, canjes, cuenta, caja y admin son privados.
- **Decisión abierta (preguntar antes de implementar):** si las fichas de comercio tienen que aparecer en buscadores. Con CSR, Google puede indexarlas renderizando JS, pero tarde y con menos garantías; las previews al compartir por WhatsApp o redes no ejecutan JS, así que no ven título ni imagen propios. Opciones (prerender en el build, una función de Vercel que sirva el HTML con meta tags, o SSR) en [references/seo-spa.md](references/seo-spa.md). Elegir una es un cambio de arquitectura: va a un ADR.

## 1. Reglas duras
- Elemento nativo primero: `<a href>` (vía `<Link>`) navega, `<button>` ejecuta, `<label>` nombra, `<table>` para datos tabulares (el panel del comercio). ARIA solo cuando no hay semántica nativa, y entonces con todo el teclado del patrón.
- `<html lang="es-AR">`; un `<main>`; un `<h1>` por pantalla (docs/design.md); headings sin saltos al bajar de nivel.
- Todo control con nombre accesible, operable con teclado, con foco visible y no tapado.
- En cada cambio de ruta: el `<title>` cambia y el foco va al `h1` o al `<main>`.
- Un recurso inexistente muestra una pantalla 404 útil y, si se indexa algo, no devuelve "200 con no encontrado" a los buscadores (ver referencia).
- Lo privado se protege con autenticación, nunca solo con `robots.txt` o `noindex`. Las vistas previas de Vercel no se indexan.
- Las imágenes tienen `alt` según su función: informativa con la información, funcional con la acción, decorativa con `alt=""`.
- Las URLs son estables: minúsculas, con guiones, y si se usan slugs, el slug no es la clave primaria y cambiarlo deja un redirect.

## 2. Referencias
| Archivo | Cuándo |
|---|---|
| [references/html-and-components.md](references/html-and-components.md) | Landmarks, headings, enlaces y botones, formularios, componentes interactivos y ARIA, live regions, cambios de ruta |
| [references/wcag.md](references/wcag.md) | La tabla operativa de WCAG 2.2 AA, imágenes, pruebas manuales y automatizadas |
| [references/seo-spa.md](references/seo-spa.md) | Indexación en una SPA, `robots.txt`, `noindex`, sitemap, metadata y Open Graph, URLs y slugs, las opciones para la decisión pendiente, antipatrones y Definition of Done |

Skills relacionadas: `ux-laws-react`, `react-interface-engineering`, `web-rendering-performance`, `web-compliance-readiness`, `modern-web-guidance`.
