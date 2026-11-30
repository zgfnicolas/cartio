# Accesibilidad, ética y validación

## WCAG 2.2 AA en React
| Tema | Implementación |
|---|---|
| 2.4.7 + 2.4.11 Foco visible y no tapado | Outline `blue` de 2 px con separación de 2 px; `scroll-padding-top` igual al alto del header sticky |
| Forced colors | Indicadores con `outline` o `border` (el `ring` y las sombras desaparecen) |
| 2.5.8 Tamaño de target | 44 px en Cartio (48 en la caja), con área ampliada si el ícono es chico |
| 2.5.7 Arrastre | Si se reordenan categorías o platos arrastrando, también con botones "Subir" y "Bajar" |
| 4.1.3 Mensajes de estado | `role="status"` montado desde el inicio; `role="alert"` para errores |
| 3.3.8 Autenticación accesible | Pegar permitido en contraseñas y códigos; `autoComplete` correcto; sin acertijos |
| 3.3.7 Entrada redundante | No volver a pedir datos del mismo flujo |
| 3.2.6 Ayuda consistente | Ayuda y contacto en el mismo lugar en todas las pantallas |
| 1.4.1 Uso del color | Estado = color + ícono + texto ("Abierto" con punto y palabra) |
| 1.4.3 / 1.4.11 Contraste | Solo los pares de docs/design.md |
| 1.4.10 / 1.4.4 Reflow y zoom | Funciona al 200 % y a 320 px de ancho |
| Diálogos y hojas | Primitivas de shadcn: foco atrapado, Esc cierra, el resto inerte, el foco vuelve al disparador |
| Cambio de ruta | El `<title>` cambia y el foco va al `h1` de la pantalla nueva (`tabIndex={-1}`) |
| Botón solo con ícono | `aria-label` + `aria-hidden` en el SVG |
| Cartón de sellos | `aria-label="Cartón de sellos: 7 de 10"`; los círculos son decorativos |
| QR y cuenta regresiva | Texto alternativo con el código y el tiempo restante; el aviso de vencimiento se anuncia una sola vez, no cada segundo |
| Mapa | Siempre con la vista Lista equivalente: el mapa no es el único camino para encontrar un comercio |
| Movimiento | `motion-safe:`/`motion-reduce:`; sin autoplay ni parallax |
| Idioma | `<html lang="es-AR">` |

## Ética: sin dark patterns
Prohibido:
- confirmshaming ("No, prefiero perderme los descuentos");
- urgencia o escasez falsas ("Quedan 2 cafés gratis");
- casillas premarcadas;
- baja escondida;
- botones de rechazo camuflados;
- dobles negaciones;
- reseñas filtradas para mostrar solo las buenas.

Simetría: rechazar cuesta lo mismo que aceptar, y borrar la cuenta lo mismo que crearla. En Argentina, la protección al consumidor y la Ley 25.326 enmarcan los consentimientos (ver `web-compliance-readiness`). Si una técnica solo funciona porque el usuario no entiende lo que pasa, es manipulación.

## Validación
**Automatizada**
```tsx
test("canjear confirma de forma accesible", async () => {
  const user = userEvent.setup();
  render(<Redemption rewardId="r1" />, { wrapper: WithProviders });
  await user.click(screen.getByRole("button", { name: "Canjear" }));
  expect(await screen.findByRole("status")).toHaveTextContent(/mostrale este código/i);
});
```
Consultar por rol obliga a tener nombres accesibles. axe en tests de componentes o E2E (`vitest-axe`, `@axe-core/playwright`) es una dependencia nueva: proponela. Las herramientas automáticas detectan una fracción de los problemas.

**Manual (por feature crítica)**
- Solo teclado.
- VoiceOver en iOS y TalkBack en Android, porque Cartio se usa en el celular.
- Zoom al 200 %, `prefers-reduced-motion` y forced colors.
- Un celular real, no solo DevTools.

**Con usuarios**
- Tareas, no "¿te gusta?": encontrar un local con filtros, sumar un sello por cada método, canjear, reseñar, preguntarle al asistente (es el criterio de éxito de docs/prd.md).
- Unas 5 personas por ronda, pensando en voz alta. Se mira éxito, errores, dudas y tiempo.

## Matriz problema → principio → herramienta
| Problema | Principio | En Cartio |
|---|---|---|
| No encuentran el botón | Fitts + Von Restorff | Un solo `orange`, abajo, grande |
| Demasiadas opciones | Hick | Chips visibles mínimos, "Más filtros" |
| "No sé dónde estoy" | Reconocimiento + Jakob | Título claro, nav con estado activo, URL legible |
| Atrás rompe el flujo | Jakob | Filtros, vista y paso en la URL; `<Link>` |
| "Se siente lento" | Doherty / INP | Acuse inmediato, skeletons, spinner diferido, aviso de API dormida |
| Formularios que frustran | Chunking + Postel | `fieldset`, normalizar, validar al salir del campo, foco en el error |
| Canje cancelado sin querer | Prevención | Diálogo con verbo explícito y foco en Cancelar |
| La recompensa no se nota | Von Restorff + peak-end | `lime` solo para la recompensa, anuncio y rebote |
| Lector de pantalla bloqueado | WCAG 2.2 | Primitivas accesibles, roles, live regions, prueba manual |

## Antipatrones
Leyes como fórmulas · "máximo 7 ítems" · `div` con `onClick` · `navigate()` para algo que es un link · filtros o paso fuera de la URL · varios `orange` compitiendo · `lime` fuera de la recompensa · placeholder como etiqueta · validar en cada tecla · envío deshabilitado sin explicación · errores solo en toasts · región live montada con el mensaje · spinner para 100 ms · skeletons que mueven el layout · progreso falso · pedir la cámara sin explicar · la app inútil si se niega la ubicación · el mapa como único camino · hover-only · color como única señal · enums de la base en pantalla · mezclar vos y tú · formatos no locales · onboarding largo y obligatorio · dark patterns · probar solo con mouse en escritorio.

## Definition of Done (por pantalla o flujo)
- **Comprensión:** propósito y una sola acción primaria reconocibles en segundos; voz rioplatense consistente.
- **Carga:** solo lo relevante; nada que recordar de otra pantalla.
- **Navegación:** links y botones semánticos; estado navegable en la URL.
- **Toque:** targets de 44 px (48 en la caja); nada depende del hover.
- **Feedback:** acuse inmediato; carga, vacío, sin resultados, error, parcial y API dormida resueltos.
- **Errores:** formularios que perdonan; destructivas protegidas según el riesgo.
- **Permisos:** explicación previa y alternativa si se niegan.
- **Accesibilidad:** la tabla de WCAG cubierta y probada con teclado y con un lector de pantalla del celular.
- **Ética:** sin dark patterns.
