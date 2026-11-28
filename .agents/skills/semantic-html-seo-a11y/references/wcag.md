# WCAG 2.2 AA operativo

| Área | Criterio | Regla práctica |
|---|---|---|
| Alternativas | 1.1.1 | Logo del comercio: `alt` con el nombre (o `alt=""` si el nombre ya está al lado). Foto de reseña: describe el plato. Íconos decorativos: `aria-hidden` |
| Estructura | 1.3.1 | Headings, listas, tablas con `<th scope>`, etiquetas reales |
| Propósito | 1.3.5 | `autocomplete` en datos personales |
| Color | 1.4.1 | Nunca el único portador de significado |
| Contraste | 1.4.3 / 1.4.11 | Pares de docs/design.md: 4,5:1 texto; 3:1 bordes, íconos y foco |
| Zoom y reflow | 1.4.4 / 1.4.10 | Texto al 200 %; sin scroll horizontal a 320 px (salvo el mapa) |
| Espaciado | 1.4.12 | Sin alturas fijas que corten texto |
| Hover y foco | 1.4.13 | Tooltips descartables con Esc y persistentes |
| Teclado | 2.1.1 / 2.1.2 | Todo operable; sin trampas de foco (salvo el diálogo, que se cierra con Esc) |
| Tiempo | 2.2.1 | El QR vence a los 60 s por seguridad (RN-03, excepción por tiempo real); se avisa antes y se genera uno nuevo con un toque |
| Saltar bloques | 2.4.1 | Skip link y landmarks |
| Títulos | 2.4.2 | `<title>` único y descriptivo en cada ruta |
| Foco | 2.4.7 / 2.4.11 | Visible (también en forced colors) y no tapado por el header sticky |
| Arrastre | 2.5.7 | Alternativa de un solo toque para lo que se arrastra |
| Target | 2.5.8 | 44 px en Cartio (48 en la caja) |
| Nombre visible | 2.5.3 | El nombre accesible contiene el texto visible |
| Ayuda | 3.2.6 | Ayuda en el mismo lugar en todas las pantallas |
| Errores | 3.3.1 / 3.3.3 | Qué está mal, dónde y cómo corregirlo, en texto |
| Entrada redundante | 3.3.7 | No pedir dos veces lo mismo en un flujo |
| Autenticación | 3.3.8 | Sin pruebas cognitivas; pegar permitido |
| Nombre, rol, valor | 4.1.2 | Estados ARIA sincronizados |
| Mensajes de estado | 4.1.3 | Live regions para cambios asincrónicos relevantes |

## Imágenes y medios
- `width`/`height` o `aspect-ratio` siempre, para que no haya CLS.
- La imagen principal de la ficha sin `loading="lazy"`, con `fetchpriority="high"`; el resto con lazy.
- Fotos de reseñas que suben los usuarios: pedí una descripción opcional; si no hay, `alt` genérico con el plato o el comercio ("Foto de la reseña de Ana en Café Martínez").

## Pruebas
- **Automatizadas:** `eslint-plugin-jsx-a11y` y axe en tests o E2E (dependencias nuevas: proponelas). Detectan una fracción de los problemas.
- **Manuales, por flujo crítico:** solo teclado; zoom al 200 % y 320 px; VoiceOver en iOS y TalkBack en Android; forced colors; `prefers-reduced-motion`; nombres de comercio largos.
