---
name: ux-laws-react
description: Decisiones de UX para las pantallas de Cartio basadas en leyes de UX (Fitts, Hick, Jakob, Gestalt, carga cognitiva, Doherty/INP, peak-end), heurísticas de Nielsen y WCAG 2.2 AA — jerarquía con una sola acción primaria, estados async con acuse inmediato, carga, vacío y error con salida, formularios que perdonan, acciones destructivas proporcionales al riesgo, permisos de cámara y ubicación con explicación previa, feedback del sello y del canje, accesibilidad por teclado y lector de pantalla, ética sin dark patterns y validación con usuarios. Usala siempre que diseñes, implementes o revises una pantalla, un flujo o un componente de la web (cliente, caja del comercio o admin), aunque el pedido solo diga "cómo debería verse", "es confuso", "no se entiende" o "mejorá esta pantalla".
---

# Leyes de UX en las interfaces de Cartio

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `.agents/rules/web.md`, `docs/design.md` o `docs/prd.md`, mandan esos. La implementación en React está en `react-interface-engineering`; el estilo, en `tailwind-shadcn-design-system`; la crítica visual, en `impeccable`.

**Prioridades:** claridad → accesibilidad → predictibilidad → feedback → eficiencia → estética → memorabilidad.

## 0. Antes de diseñar o codear
- **Quién y en qué contexto:** el cliente está parado en la caja con el celular en una mano; el empleado opera la caja en una tablet, con gente esperando; el dueño edita el menú en una computadora; el admin modera denuncias.
- **Acción primaria** de la pantalla y su riesgo: ¿hay algo irreversible (canjear, borrar)?
- **Estados de los datos:** cargando, la API dormida (hasta un minuto en Render), vacío de primer uso, sin resultados, error, parcial.
- **Entrada:** toque, teclado, lector de pantalla, zoom, `prefers-reduced-motion`, forced colors; permisos de cámara y ubicación que el usuario puede negar.
- **Voz:** rioplatense, breve, de vos, sin emojis ni signos de exclamación dobles (docs/design.md › Voz).
- **Validación:** qué tarea se prueba y cómo se mide.

## 1. Reglas duras
- HTML semántico primero: `<button>` para acciones, `<Link>` para navegar, `<label>` real, `<fieldset>`/`<legend>`, un `h1` por pantalla.
- Todo control con nombre accesible, operable por teclado, con foco `blue` visible y no tapado por el header.
- Toda operación async con acuse inmediato y estados explícitos; los mensajes se anuncian con `role="status"` o `role="alert"`.
- La URL refleja el estado navegable (filtros, vista, paso): Atrás, recargar y compartir funcionan.
- Una sola acción primaria (`orange`) a la vista.
- Destructivas con protección proporcional: deshacer > confirmación > confirmación tipeada.
- Cámara y ubicación se piden solo después de explicar para qué, y la app funciona si el usuario dice que no (HU con QR en la caja como alternativa).
- Sin dark patterns: rechazar cuesta lo mismo que aceptar.
- La consistencia vive en los componentes y tokens del sistema, no en clases ad hoc.

## 2. Cómo usar las leyes
Las leyes generan hipótesis; las pruebas con usuarios las confirman o las descartan.

| Principio | Solidez | En Cartio |
|---|---|---|
| Fitts | Alta | Botón primario grande y abajo, en la zona del pulgar; 48 px en la caja |
| Hick-Hyman | Alta en elecciones simples | Pocos chips de filtro visibles; el resto detrás de "Más filtros" |
| Gestalt (proximidad, similitud, región) | Alta | Escala de espaciado (`space-1` dentro del campo, `space-6` entre tarjetas) |
| Memoria de trabajo (~4 chunks) | Alta como principio | Reconocer antes que recordar: el cartón muestra cuántos faltan y qué se gana |
| Jakob | Alta | Convenciones del celular y del navegador: Atrás funciona, la lupa busca |
| Doherty | Histórico | Hoy: INP ≤ 200 ms y acuse en el mismo frame |
| Peak-end | Moderada | El pico es sumar el sello; el final, el canje entregado |
| Von Restorff | Moderada | `lime` solo para la recompensa: si aparece en otro lado, pierde el significado |
| Goal gradient | Moderada | "Te faltan 3 para el café gratis"; nunca inflar el progreso |
| Zeigarnik | Mixta | Retomar el borrador de la reseña, no generar ansiedad |

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/perception-and-decision.md](references/perception-and-decision.md) | Jerarquía, Gestalt, Hick, carga cognitiva, familiaridad, Postel, Fitts, onboarding |
| [references/feedback-states-errors.md](references/feedback-states-errors.md) | Acuse e INP, indicadores de carga, estados de datos, formularios, destructivas, permisos, peak-end |
| [references/accessibility-ethics-validation.md](references/accessibility-ethics-validation.md) | WCAG 2.2 en React, dark patterns, validación automatizada, manual y con usuarios, matriz problema → principio, antipatrones, Definition of Done |
