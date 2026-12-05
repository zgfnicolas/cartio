---
name: production-readiness-audit
description: Auditoría de Cartio antes de la demo, de un lanzamiento o de un release mayor — inventario de rutas, formularios, terceros y secretos; gates automáticos (secretos en apps/web/.next/static y en NEXT_PUBLIC_*, source maps, placeholders, axe, headers, dependencias); revisión manual de los flujos críticos del PRD (registro, sellos por los dos métodos, canje, reseña, asistente) en un celular real; reglas RN-01 a RN-04 y RN-30 con su evidencia; operación con planes gratuitos (Render dormida, Supabase pausado, cuotas de Groq, Mailjet, backups, rollback); y un informe con veredicto GO / NO GO y hallazgos P0–P3 con evidencia, responsable y retest. Orquesta las demás skills del repo y no las reemplaza. Usala siempre que se pida revisar si Cartio "está listo", preparar la demo o la entrega, hacer un checklist de lanzamiento o priorizar lo que falta, aunque el pedido solo diga "¿podemos mostrar esto?", "revisá todo" o "qué falta para entregar".
---

# Auditoría de preparación de Cartio

Adaptada a Cartio. Mandan `AGENTS.md`, `docs/prd.md` (métricas de éxito de la demo), `docs/business_rules.md`, `docs/roles.md` y el plan activo en `docs/plans/`.

Es un proceso de verificación: cómo se arregla cada cosa está en otras skills (sección 3). **Prioridades:** seguridad → integridad de los sellos y canjes → flujos críticos → accesibilidad → performance → presentación.

## 0. Antes de empezar, fijá
| Dato | Ejemplo |
|---|---|
| Qué se audita | El commit exacto y el entorno (URL de Vercel de producción o una vista previa) |
| Para qué | La demo del curso, la entrega final o un release mayor |
| Flujos críticos | Los de `docs/prd.md` › Métricas de éxito: encontrar un comercio con filtros, sumar un sello con cada QR (el cliente muestra su QR o escanea el QR del comercio), canjear, dejar una reseña y recibir una respuesta útil del asistente. Más registro, verificación de email y login |
| Dispositivos | Al menos un Android con Chrome y un iPhone con Safari, de gama media, con datos móviles |
| Datos | Los de demo (ficticios), cargados con `npm run db:seed` |

## 1. Reglas
- Auditá un commit fijo; los resultados tienen que poder repetirse.
- La auditoría **no cambia nada por su cuenta**: informa. Arreglar, tocar CI o despliegue, rotar claves o correr el seed contra producción se propone y espera confirmación (AGENTS.md › Límites).
- **Veredicto:**
  - un P0 abierto, un P1 de seguridad abierto o un flujo crítico roto → NO GO;
  - un P2 → riesgo aceptado por escrito por el equipo;
  - un P3 → backlog.
- Todo lo que se pueda automatizar queda propuesto como gate del CI (`cicd-github-actions`), para que no vuelva.
- Un secreto expuesto se da por comprometido: se revoca y se rota; borrarlo del código no alcanza.
- Las reglas inviolables de AGENTS.md (RN-01, RN-02, RN-03, RN-10, RN-11, RN-30, denegar por defecto) se verifican con un test o una prueba manual con evidencia, no por lectura del código.

## 2. Severidad y formato del informe
| Severidad | Criterio en Cartio | Ejemplos |
|---|---|---|
| P0 | Sellos o canjes falsificables, datos de otro usuario expuestos, secreto filtrado, flujo de la demo roto | Un token QR reutilizable (RN-03), sumar dos sellos el mismo día (RN-02), ver la reseña o el canje de otro por su ID, la clave de Groq en el bundle |
| P1 | Hay que corregirlo antes de mostrar o entregar | Validación solo en el front, una ruta sin `requireMembership`, el asistente inventa un comercio (RN-30), un flujo roto en iPhone, los correos de verificación caen en spam |
| P2 | Degrada la calidad o la accesibilidad | INP malo en el listado, foco que se pierde al abrir una hoja, falta el título de una pantalla, 404 poco útil |
| P3 | Pulido | Imagen para compartir la ficha, textos, iconos de la PWA |

Formato (en el chat, o en `docs/auditorias/<date>.md` si se pide guardarlo):
```markdown
# Auditoría de Cartio @ <commit> — <fecha>
Entorno: <URL> · Objetivo: demo | entrega | release
Veredicto: GO | GO con riesgos aceptados | NO GO
Resumen: P0 n · P1 n · P2 n · P3 n

## SEC-001 — Clave de Groq en el bundle de la web   [P0]
- Control: los secretos viven solo en la API
- Evidencia: `grep -r "gsk_" apps/web/.next/static` encuentra la clave en un chunk de `/_next/static/`
- Riesgo: cualquiera consume la cuota de Groq y el asistente deja de responder en la demo
- Remediación: quitar la variable `NEXT_PUBLIC_*`, llamar a Groq solo desde la API, **revocar y rotar** la clave
- Responsable / fecha: Back 1 · <fecha>
- Retest: gate de secretos en el bundle en el CI + nueva búsqueda en el build
```
Cada hallazgo lleva control, evidencia reproducible, riesgo, severidad, remediación, responsable con fecha, y retest. No se cierra sin retest.

## 3. Pasos
1. **Inventario:** rutas públicas y protegidas (contra `docs/roles.md`), formularios, terceros (Supabase, Groq, Mailjet, OpenStreetMap), secretos y dónde vive cada uno, permisos del navegador (cámara, ubicación).
2. **Gates automáticos** sobre el commit: ver [references/gates.md](references/gates.md).
3. **Revisión manual por dominio**, empezando por la seguridad y los flujos críticos: ver [references/checklist.md](references/checklist.md). Cada dominio deriva a su skill:

   | Dominio | Skill |
   |---|---|
   | Seguridad de la API y del código | `security-audit` (modo guía; modo auditoría completa solo si se pide) |
   | Auth, sesiones y permisos | `identity-sessions-authorization` |
   | Endpoints y contrato | `api-engineering` |
   | Base, concurrencia y backups | `postgresql-engineering` |
   | Privacidad, términos e IA | `web-compliance-readiness` |
   | HTML, accesibilidad y SEO | `semantic-html-seo-a11y` |
   | Pantallas y flujos | `ux-laws-react` |
   | Performance | `web-rendering-performance` |
   | CI, deploy y rollback | `cicd-github-actions` |
4. **Pruebas de falla:** sin red, la API dormida, una sesión vencida a mitad del canje, un QR vencido, doble toque en "Canjear".
5. **Clasificar** en P0–P3 con evidencia y escribir el informe con el veredicto.
6. **Retest** de lo corregido y gate propuesto para cada hallazgo que se pueda automatizar.

Terminado = cada flujo crítico probado en los dos dispositivos, cada dominio de la tabla revisado con su resultado anotado (aunque sea "sin hallazgos"), y el veredicto escrito.
