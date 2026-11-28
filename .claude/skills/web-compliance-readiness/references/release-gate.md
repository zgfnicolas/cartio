# Gate de lanzamiento

## Gates
| Gate | Tipo | Bloquea si |
|---|---|---|
| Inventario y terceros (`compliance/`) al día y consistentes | CI (si se aprobó el script) o revisión | Un tercero o un dato en el código que no está en el inventario |
| CSP | Revisión | Un host cargado que no está en `vendors.yaml` |
| Requests salientes del front | Revisión con DevTools (pestaña Network) en los flujos principales | Un pedido a un dominio no declarado, o datos personales en una URL |
| Logs | Revisión | Emails, coordenadas, tokens o consultas completas en los logs |
| Permisos | Prueba manual | La app se rompe si se niega la cámara o la ubicación, o los pide sin explicar |
| Documentos | Revisión | Política o términos desactualizados respecto del inventario; aceptación sin registrar |
| Derechos | Prueba manual | Exportar o borrar la cuenta no funciona de punta a punta (incluidas las fotos en Storage) |
| Contenido de usuarios | Prueba manual | Denunciar, moderar y notificar al autor no funciona |
| IA | Revisión | El asistente no se presenta como IA, manda datos innecesarios a Groq o inventa (RN-30) |
| Indexación | Revisión | Rutas privadas o vistas previas indexables (`semantic-html-seo-a11y`) |
| Preguntas ⚖️ | Humano | Edad mínima, transferencia internacional, registro ante la AAIP o destino de las reseñas al borrar la cuenta, sin respuesta |

**Disparadores de revisión:** un dato personal nuevo · un tercero nuevo (SDK, API, CDN) · analítica, pixels o replay · un permiso del navegador nuevo · un cambio en el asistente o en el proveedor de IA · un tipo de upload nuevo · cobros · usuarios fuera de Argentina · campañas con influencers o afiliados.

## Antipatrones
Copiar la política de privacidad de otro sitio · decir "no compartimos datos" mientras se mandan a Groq · inventario que nadie actualiza · casillas premarcadas · aceptación por un link escondido en el pie · términos sin versión o editados sobre la versión aceptada · pedir la ubicación al abrir la app sin explicar · guardar la ubicación "por las dudas" · fotos con EXIF · coordenadas o emails en los logs · contexto innecesario a Groq · asistente que se hace pasar por persona · asistente que inventa comercios · reseñas falsas o generadas con IA · ocultar las negativas · moderación sin motivo registrado · borrar la cuenta sin borrar las fotos de Storage · derechos sin un camino real · analítica agregada sin pasar por el inventario · rutas privadas indexables · revisar todo el día antes de la demo.

## Definition of Done
- **Base:** inventario de datos, de terceros y del asistente al día; CSP derivada de los terceros.
- **Privacidad:** permisos con explicación previa y alternativa; sin datos personales en logs ni URLs; exportar y borrar la cuenta funcionan de punta a punta.
- **Legal:** política y términos generados o verificados contra el inventario, versionados y con la aceptación registrada; las preguntas ⚖️ listadas y respondidas (o explícitamente pendientes para el lanzamiento real).
- **Contenido:** reseñas verificadas; denuncia y moderación probadas; fotos sin EXIF; normas de la comunidad publicadas.
- **IA:** se presenta como IA; contexto mínimo a Groq; no inventa (RN-30).
- **Indexación:** lo privado no se indexa.
