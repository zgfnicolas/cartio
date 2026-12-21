---
name: web-compliance-readiness
description: Preparar y auditar Cartio antes de lanzar en privacidad, consentimiento, contenido de usuarios e IA — Argentina primero (Ley 25.326 y AAIP), inventario de datos y de terceros (Supabase, Groq, Mailjet, OpenStreetMap) en el repo, ubicación y cámara con consentimiento informado, sin datos personales en logs, privacidad y términos versionados con aceptación registrada, derechos de acceso y supresión, reseñas verificadas y moderación sin ocultar las negativas, fotos y copyright, aviso de que el asistente es IA, CSP derivada de los terceros y un gap report como release gate. Usala siempre que se agregue un dato personal, un tercero, un permiso del navegador, un texto legal, una feature de reseñas o del asistente, o antes de una demo o un lanzamiento, aunque el pedido solo diga "privacidad", "términos", "¿esto se puede guardar?" o "revisá que esté todo en regla". No reemplaza asesoramiento jurídico.
---

# Compliance de la web antes de lanzar

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `docs/prd.md`, `docs/data_model.md` o `docs/adr/`, mandan esos.

**Alcance:** controles técnicos, evidencia y procesos para que alguien con formación jurídica pueda revisar algo verificable. Esta skill no determina qué ley aplica ni reemplaza a un abogado: toda decisión marcada ⚖️ requiere revisión jurídica (o, en el curso, la del docente).

**Regla rectora:** lo que construimos = lo que decimos = lo que registramos = lo que compartimos con terceros = lo que la persona aceptó. Una diferencia material bloquea el lanzamiento.

**Prioridades:** legalidad → privacidad → elección del usuario → integridad de los datos → veracidad → métricas.

## 0. Contexto de Cartio
| Tema | Situación |
|---|---|
| Mercado | Argentina. Usuarios de otros países: no previstos (si aparecen, [references/other-jurisdictions.md](references/other-jurisdictions.md)) |
| Modelo | B2C gratuito + panel para comercios; proyecto de curso |
| Datos personales | Email, nombre, hash de contraseña, sesiones, visitas y sellos (hábitos de consumo), reseñas y fotos, consultas al asistente, ubicación en búsquedas y en el escaneo (no se guarda, docs/data_model.md) |
| Datos sensibles | No previstos. Las fotos de reseñas pueden mostrar caras: tratalas como dato personal |
| Menores | Sin decisión ⚖️ (edad mínima del registro) |
| Cobros | No hay |
| Tracking | No hay analítica, pixels ni session replay. Agregar cualquiera es un cambio que pasa por esta skill |
| Terceros | Supabase (base y Storage), Render (API), Vercel (web), Groq (el único proveedor de IA hoy; la cadena con OpenRouter —**entrena con los datos**—, Cerebras, Gemini y Mistral es destino, #324, y se suma al inventario cuando se active), Mailjet (correo), OpenStreetMap (tiles del mapa), Google Maps (link externo) |
| Contenido de usuarios | Reseñas con fotos, respuestas del dueño, denuncias moderadas por el admin |
| IA | Asistente que responde sobre comercios, menús y reseñas (RN-30), con una cadena de proveedores gratuitos (ADR 0015). A cualquier proveedor llega solo texto anonimizado (RN-42); un proveedor que entrena con los datos nunca recibe historial ni memorias. La **memoria del cliente** es opcional, apagada por defecto, con consentimiento y borrable (HU-28); las restricciones de salud son datos sensibles (Ley 25.326) |

## 1. Reglas duras
- Inventario de datos y de terceros versionado en el repo (`compliance/`) y actualizado en el mismo cambio que agrega un dato o un tercero.
- Ningún tercero recibe datos que el inventario y la política de privacidad no declaran.
- La ubicación y la cámara se piden con una explicación previa, solo para su finalidad, y la app funciona sin ellas.
- Sin datos personales en logs, URLs ni reportes de error: sin emails, tokens, coordenadas ni el texto de las consultas al asistente salvo finalidad documentada.
- Política de privacidad y términos versionados; la aceptación queda registrada con versión, fecha y mecanismo.
- Derechos operativos: acceso, rectificación y supresión con un camino real, no solo escrito.
- Reseñas solo de visitas verificadas (RN-10); la moderación aplica los mismos criterios a positivas y negativas; nada de reseñas inventadas, tampoco en el seed que se muestra como real.
- El asistente se presenta como IA, y no se le mandan datos que no necesita.
- Con uploads: canal de denuncia, revisión y respuesta funcionando de punta a punta.
- Crear tablas (registro de aceptaciones, solicitudes de derechos) es una migración: requiere confirmación y actualizar `docs/data_model.md`.

## 2. Formato de entrega: gap report
| Hallazgo | Evidencia (URL, request, archivo) | Norma o criterio | Severidad (BLOCKER/HIGH/MEDIUM/LOW) | Dueño | Fix |
|---|---|---|---|---|---|

Además: los diffs de `compliance/` y del código, y una lista aparte de preguntas ⚖️ concretas.

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/argentina-and-data.md](references/argentina-and-data.md) | Ley 25.326, inventario como código, terceros, permisos del navegador, logs, derechos, retención, brechas |
| [references/legal-ugc-ai.md](references/legal-ugc-ai.md) | Política de privacidad y términos, aceptación versionada, reseñas y fotos, denuncias y moderación, asistente de IA, comunicación veraz, CSP |
| [references/release-gate.md](references/release-gate.md) | Gate de lanzamiento, disparadores de revisión, antipatrones, Definition of Done |
| [references/other-jurisdictions.md](references/other-jurisdictions.md) | Solo si hay usuarios fuera de Argentina, analítica o publicidad, cobros o apps en las tiendas |

Skills relacionadas: `identity-sessions-authorization` (cuentas y borrado), `ux-laws-react` (sin dark patterns), `semantic-html-seo-a11y` (indexación de lo privado), `web-rendering-performance` (headers en Vercel), `security-audit`.
