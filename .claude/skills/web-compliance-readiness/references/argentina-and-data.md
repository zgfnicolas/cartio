# Argentina y datos personales

## Marco (punto de partida ⚖️)
- **Ley 25.326 de Protección de Datos Personales**, vigente. Exige:
  - consentimiento libre, expreso e informado;
  - finalidad determinada;
  - calidad de los datos (los necesarios, nada más);
  - seguridad y confidencialidad;
  - derechos de acceso, rectificación, actualización y supresión;
  - registro de las bases ante la AAIP (Agencia de Acceso a la Información Pública), salvo los casos que la normativa exceptúa ⚖️;
  - condiciones para transferir datos al exterior: Supabase, Render, Vercel y Groq procesan fuera de Argentina ⚖️.
- Hay una reforma de la ley en trámite, pero no crea obligaciones actuales.
- **Ley 24.240 de Defensa del Consumidor:** información clara y trato digno. El botón de arrepentimiento y el de baja aplican a contrataciones a distancia; Cartio no cobra, pero si un día cobra, aplican ⚖️.
- **Ley 11.723 de Propiedad Intelectual:** fotos y textos de los usuarios (ver legal-ugc-ai.md).

Para un proyecto de curso, el objetivo realista es que el diseño **cumpla los principios** y que quede documentado qué haría falta en un lanzamiento real (por ejemplo, el registro ante la AAIP).

## Inventario como código
```
compliance/   # propuesta: todavía no existe en el repo
├── data-inventory.yaml   # qué dato, de dónde, para qué, a quién va, cuánto se guarda, cómo se borra
├── vendors.yaml          # terceros: qué reciben, dónde procesan, para qué, enlace a sus términos
├── legal-docs.yaml       # documentos: versión, vigencia, revisión
└── ai-features.yaml      # el asistente: qué recibe, qué devuelve, cómo se presenta
```
Crear la carpeta es un cambio de estructura: proponelo. Un script de validación en CI (esquema Zod de cada YAML, terceros referenciados que existan) suma una dependencia de lectura de YAML: también se confirma.

```yaml
# compliance/vendors.yaml
- id: groq
  purpose: respuestas del asistente (RN-30)
  receives: [texto de la consulta, fragmentos de menús y reseñas públicas]
  never_receives: [email, nombre, ubicación, tokens]
  region: EE.UU.
  retention: según los términos del proveedor ⚖️ (verificar si usa los datos para entrenar)
  disclosed_in: [privacy#assistant]

- id: openstreetmap-tiles
  purpose: mapa base
  receives: [IP y zona visible del mapa, por el pedido de tiles]
  disclosed_in: [privacy#map]
  notes: respetar la política de uso de tiles de OSM y mostrar la atribución
```
```yaml
# compliance/data-inventory.yaml
- id: visit
  source: validación del QR en la caja o del QR del comercio
  purpose: [sumar sellos (RN-01), habilitar la reseña (RN-10)]
  vendors: [supabase]
  retention: vida de la cuenta ⚖️ (definir si se anonimiza después)
  deletion: baja de la cuenta
- id: location.search
  source: navegador, con permiso
  purpose: [ordenar por distancia, geocerca del QR del comercio (RN-04)]
  stored: false            # docs/data_model.md: viaja, no se guarda
```

## Permisos del navegador
- **Ubicación:** se pide al buscar cerca o al escanear el QR del comercio, después de explicar para qué. No se guarda (docs/data_model.md), no va a los logs y no se manda a Groq.
- **Cámara:** solo para leer el QR. Ningún cuadro se sube ni se guarda.
- Si se niega cualquiera de los dos, la app funciona: QR del cliente en la caja; listado sin distancia.

## Logs y reportes de error
- La API ya redacta `authorization` y cookies (`express-backend-engineering`). Sumá a la redacción emails, coordenadas y el texto completo de las consultas al asistente.
- En el front, nada de `console.log` con datos de la cuenta. Si se agrega un servicio de errores, es un tercero nuevo: va al inventario, sin `sendDefaultPii` y sin session replay.
- URLs sin datos sensibles: los tokens de verificación y de recuperación de contraseña viajan en la URL por necesidad. Que no queden en logs, y que vencen y son de un solo uso (`identity-sessions-authorization`).

## Derechos de los titulares
| Derecho | Implementación | Plazo de referencia ⚖️ |
|---|---|---|
| Acceso | Exportar desde la cuenta (JSON con perfil, visitas, sellos, canjes, reseñas) o por pedido verificado | 10 días corridos |
| Rectificación y actualización | Editar el perfil; pedido para lo que no se edita | 5 días hábiles |
| Supresión | Baja de la cuenta (RN-23): el usuario se anonimiza en una transacción (sesiones revocadas, tokens borrados); el usuario elige si sus reseñas quedan firmadas como "Usuario dado de baja" o se borran; las fotos de las reseñas borradas se borran de Storage | 5 días hábiles |
| Retiro del consentimiento | Dejar de usar la ubicación o borrar la cuenta | Inmediato hacia adelante |

- La identidad se verifica con la sesión iniciada antes que pidiendo documentos.
- Cada pedido queda registrado (tipo, fecha, estado, cierre) sin duplicar los datos exportados.
- El borrado incluye los archivos en Supabase Storage, no solo las filas.

## Retención y brechas
- Cada fila del inventario tiene una retención y un mecanismo que la aplica. Sin mecanismo, el plazo es ficción: tokens vencidos y sesiones revocadas se limpian con una tarea idempotente.
- Runbook de brechas: detección → contención (rotar `JWT_SECRET`, revocar sesiones) → evaluación → notificación a los afectados y a la AAIP según la normativa ⚖️ → registro del incidente, aunque no se notifique.
