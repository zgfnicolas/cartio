# Roadmap

## Ahora — v0.x (MVP, unas 3 semanas desde el 30/11)

Objetivo: la demo completa del curso funcionando en producción, en un celular. Alcance: [prd.md](prd.md) › Alcance.

- **Semana 1: base y esqueleto desplegado.**
  - Herramientas del monorepo.
  - Esqueleto desplegado en los días 2–3: `/api/health` en Render detrás del rewrite de Vercel, una consulta a Supabase y un mail por Mailjet.
  - API base, autenticación y web base.
  - En paralelo, los componentes del sistema de diseño y el mapa con datos simulados.
  - Plan: [plans/2026-11-30_project-foundation.md](plans/2026-11-30_project-foundation.md).
- **Semana 2: producto.**
  - Descubrimiento (lista, mapa, filtros), ficha y menú.
  - Sellos con los dos QR, Modo caja, recompensas y canjes.
  - Reseñas con fotos, panel del dueño y favoritos.
  - Desde esta semana, las versiones quedan congeladas: solo parches de seguridad.
- **Semana 3: cierre.**
  - Asistente de IA, moderación, administración, baja de usuario y métricas.
  - Seed de demo y E2E del guion.
  - Ensayo de la demo.

**Criterio de salida:** el guion de [demo-script.md](demo-script.md) se completa sin errores, en menos de 5 minutos, en los tres dispositivos.

**Recorte si no llega el tiempo, en este orden:**
1. métricas;
2. respuestas del dueño;
3. favoritos;
4. fotos en reseñas;
5. baja de usuario.

Lo que se recorte pasa a v1.0 y se anota en el PRD. En el mismo cambio se ajustan el guion y el E2E (`docs/demo-script.md` › Qué cubre el E2E).

## Próximo — v1.0

- Tema oscuro.
- Aviso por mail cuando un cliente completa los sellos de una recompensa.
- Autoregistro de comercios con aprobación del administrador.
- Invitaciones de empleados sin cuenta, cambio de email y suspensión de cuentas.
- Historial de conversación y preferencias en el asistente.
- Feriados y cierres temporales.

## Más adelante

- Pedidos y reservas.
- Integración con sistemas de caja.

Las tareas del MVP se cargan como specs y tickets en GitHub (flujo en `CONTRIBUTING.md`).
