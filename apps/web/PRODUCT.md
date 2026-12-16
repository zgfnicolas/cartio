# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Cliente (principal):** personas de Corrientes capital que buscan dónde comer en restaurantes, cafeterías, heladerías, comida rápida y panaderías. Usan la app sobre todo en el celular, muchas veces cerca del comercio o en la caja.
- **Dueño y empleado (secundario):** cargan el menú, otorgan sellos con el QR y entregan recompensas desde el panel o el Modo caja.
- **Administrador:** da de alta comercios y dueños y modera denuncias.

## Product Purpose

Que cualquier persona encuentre dónde comer en su ciudad, junte beneficios en todos sus lugares con una sola app y elija a partir de opiniones de gente que de verdad comió ahí (`docs/prd.md` › Visión).

## Positioning

- Menús, ubicación y puntuación en un solo lugar, en lista o en mapa.
- Un cartón de sellos por comercio en la misma cuenta, que solo suma con una visita validada por el servidor (RN-01).
- Reseñas siempre verificadas por una visita, con platos y precios (RN-10, RN-11).
- Un asistente que responde "¿dónde se come el mejor asado?" solo con comercios, platos y reseñas del sistema; nunca inventa (RN-30).

## Operating Context

- PWA instalable; se diseña primero para el celular (375 px) y escala a escritorio.
- Navegación por rol (`docs/screens.md` › Navegación por rol y tamaño de pantalla): barra inferior en el celular y superior en escritorio para el cliente; panel lateral para el dueño y el administrador; el empleado solo usa el Modo caja.
- El asistente exige sesión de cliente con el email verificado (RN-22) y tiene 20 consultas por día (RN-31). Las preguntas las procesa un proveedor externo de IA (Groq) y no se guardan.

## Capabilities and Constraints

- Alcance del MVP y fuera de alcance: `docs/prd.md` › Alcance. Sin pedidos, pagos ni reservas.
- Reglas de negocio con ID en `docs/business_rules.md`; permisos en `docs/roles.md`; vocabulario en `GLOSSARY.md` (comercio, no "local"; recompensa, no "premio").
- El asistente responde con hasta 3 comercios del sistema, cada uno con producto, precio, puntuación, cantidad de reseñas y enlace a su ficha (HU-11). El texto que ve la persona lo arma el servidor; la web no muestra texto del modelo (RN-30).
- Proyecto de curso: solo servicios gratuitos (Render 512 MB, Vercel, Supabase, Groq gratuito).
- Fuera de alcance del asistente: historial de conversación y preferencias del usuario (`docs/prd.md` › Siguientes versiones).

## Brand Commitments

- Nombre: Cartio. Logo e ícono en `apps/web/public/icons/` (`docs/design.md` › Logo).
- Voz rioplatense y breve, de vos, sin emojis ni signos de exclamación dobles (`docs/design.md` › Voz).
- Lo que ejecuta la máquina va en inglés; lo que lee una persona, en español rioplatense (ADR 0009).

## Evidence on Hand

- Datos de demo: 30 comercios ficticios de Corrientes capital, con menús, fotos, visitas y unas 390 reseñas (`docs/demo-data.md`, seed). Son ficticios: no presentarlos como comercios reales.
- No hay testimonios, clientes reales, métricas de uso ni prensa: no inventarlos.

## Product Principles

1. Solo datos verdaderos del sistema: ni el asistente ni la interfaz inventan comercios, puntajes ni motivos (RN-30).
2. Un sello, una reseña y un canje solo valen si el servidor los valida; el celular nunca decide (RN-01, RN-03, RN-10).
3. Primero el celular y la acción a mano: encontrar dónde comer y sumar un sello en pocos toques.
4. Lo que no está permitido explícitamente, se niega (`docs/roles.md`).

## Accessibility & Inclusion

- Áreas táctiles de 44 px o más, inputs de 16 px o más, etiqueta visible en cada campo y `aria-label` en botones solo con ícono (`.claude/rules/web.md`).
- Animaciones solo con `prefers-reduced-motion: no-preference`; el error siempre con ícono y texto (`docs/design.md`).
