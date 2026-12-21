# Documentos legales, contenido de usuarios e IA

## Documentos
| Documento | Por qué en Cartio |
|---|---|
| Política de privacidad | Hay datos personales |
| Términos y condiciones | Hay cuentas, reseñas y fotos |
| Normas de la comunidad | Qué se puede publicar en reseñas y respuestas, y qué pasa si no |
| Aviso del asistente | Qué es, qué datos usa y sus límites (RN-30) |
| Declaración de accesibilidad | Recomendable |

**Contenido mínimo de la política de privacidad** (verificado contra `compliance/data-inventory.yaml`):
- responsable y contacto;
- qué datos se recolectan y de dónde;
- para qué se usa cada uno;
- a qué terceros van y en qué país procesan;
- cuánto se guardan;
- cómo ejercer los derechos (y la mención a la AAIP como autoridad de control);
- ubicación y cámara;
- el asistente de IA;
- menores;
- versión y fecha.

Se escribe en la voz de Cartio: clara, de vos, sin jerga. No se copia de otro sitio ni de un generador sin revisar.

## Aceptación versionada
- En el registro: casilla **sin premarcar** junto al botón, con links a la versión exacta de los términos y la privacidad. El botón exige la casilla y, si falta, dice qué falta.
- Cada versión es inmutable y tiene su URL (propuesta; hoy es una sola página, `/terminos-y-privacidad`, con su fecha de actualización). Un cambio material genera una versión nueva y se pide aceptarla de nuevo en el próximo ingreso ⚖️.
- Registro de la aceptación: usuario, documento, versión, fecha y mecanismo (`registro`, `re-aceptacion`). Es una tabla nueva: migración con confirmación.
- Cláusulas de jurisdicción, limitación de responsabilidad o renuncia a reclamos: solo con revisión jurídica ⚖️. En relaciones de consumo suelen ser abusivas (Ley 24.240).

## Reseñas, fotos y moderación
- **Integridad:** solo con visita verificada (RN-10), una por visita (RN-11). No se crean reseñas falsas ni con IA, no se ocultan las negativas y no se ordena "lo mejor primero" sin decirlo. El seed de demo puede tener reseñas de prueba, pero no se presentan como reales en una versión pública.
- **Respuestas del dueño:** se muestran como respuesta del comercio, sin poder editar ni borrar la reseña del cliente.
- **Fotos:** el usuario conserva la autoría (Ley 11.723) y otorga a Cartio una licencia limitada para mostrarlas en el servicio. Los términos lo dicen. Antes de guardar, se quitan los metadatos EXIF (que pueden incluir la ubicación). Las caras de terceros son dato personal: las normas piden no subir fotos de otras personas sin su permiso.
- **Denuncias (HU-21):**
  1. cualquier usuario denuncia una reseña o una foto con un motivo;
  2. el admin revisa;
  3. la acción (mantener, ocultar, borrar) queda registrada con el motivo;
  4. el autor recibe el motivo de la decisión;
  5. el autor puede pedir una revisión.

  Mismos criterios para reseñas positivas y negativas, publicados en las normas de la comunidad.
- **Reclamos de copyright:** el mismo canal de denuncia sirve para "esta foto es mía". En Argentina no hay un safe harbor equivalente al de EE.UU. ⚖️: actuar rápido ante un reclamo fundado reduce el riesgo.

## Asistente de IA
```yaml
# compliance/ai-features.yaml
- id: assistant
  role: integra un LLM de terceros (hoy Groq; una cadena de proveedores desde #324) y lo ofrece como función propia
  interaction: chat directo
  output: texto con comercios, platos y reseñas del sistema (RN-30)
  user_data_sent: [texto de la consulta]
  context_sent: [fragmentos de menús y reseñas públicas]
  never_sent: [email, nombre, ubicación precisa, historial de visitas]
  disclosure: { ui: "Asistente de IA", where: encabezado del chat y primer mensaje }
  consequential: false
```
- Se presenta como IA siempre, aunque ninguna ley argentina lo exija hoy: que alguien crea que habla con una persona es engañoso.
- No se le atribuyen capacidades que no tiene ("siempre acierta"): las respuestas dicen de dónde salen (comercios y reseñas del sistema).
- Antes de mandar el contexto al proveedor de IA (hoy Groq), se quita lo que no hace falta, y el texto de las personas va anonimizado (RN-42). Las consultas son datos personales: retención y acceso definidos en el inventario.
- Si el asistente no tiene datos para responder, lo dice (RN-30). Nunca inventa comercios ni platos.

## Comunicación veraz
- Toda afirmación objetiva en la landing o en la demo ("reseñas 100 % verificadas", "X comercios") tiene un dato que la respalda.
- Correos: Cartio solo manda correos transaccionales (verificación, recuperación). Si se suma un correo de marketing, necesita consentimiento previo y baja en un clic.

## CSP derivada de los terceros
La Content-Security-Policy de la web se arma desde `vendors.yaml` (propuesta): si un tercero no está ahí, no puede cargar. Hoy la CSP vive en `apps/web/proxy.ts` y `apps/web/next.config.ts`, no en `vercel.json`. Punto de partida (configuración de despliegue: confirmar):
```
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';      /* revisá si Leaflet o shadcn lo necesitan; quitalo si no */
img-src 'self' data: https://*.tile.openstreetmap.org https://<proyecto>.supabase.co;
connect-src 'self';                     /* la API va por /api en el mismo origen */
frame-ancestors 'none';
base-uri 'self';
form-action 'self'
```
