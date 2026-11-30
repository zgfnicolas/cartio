# Checklist por dominio

Cada punto se marca con evidencia: un test, un comando, una captura o la descripción de la prueba manual. "Lo leí en el código" no cuenta como evidencia para las reglas inviolables.

## 1. Seguridad (`security-audit`, `identity-sessions-authorization`, `api-engineering`)
- [ ] Ningún secreto en Git, en el bundle, en los logs ni en `VITE_*`. Las claves de Groq, Supabase y Mailjet están solo en los paneles de Render.
- [ ] Toda ruta tiene política explícita, y lo no permitido se niega (`docs/roles.md`). Prueba: llamar sin token, con un cliente y con un empleado de otro comercio.
- [ ] Autorización por objeto: pedir la visita, el canje o la reseña de otro usuario por su ID devuelve 404.
- [ ] Mass assignment: mandar `role`, `merchantId` o `status` de más en el body no cambia nada.
- [ ] Contraseñas con argon2id. El refresh reutilizado revoca todas las sesiones. Los tokens de verificación y recuperación son de un solo uso.
- [ ] Límites de intentos en login, registro, recuperación y en el asistente (20 consultas por usuario).
- [ ] Los errores al cliente son RFC 9457 genéricos, sin stack ni SQL.
- [ ] Supabase: la Data API está cerrada o hay RLS en todas las tablas, y las tablas no se pueden leer con la clave pública (`postgresql-engineering`).
- [ ] Buckets de Storage: las fotos de reseñas se suben con URL firmada y no se pueden listar.

## 2. Integridad de sellos, canjes y reseñas
- [ ] RN-01: el celular no puede sumar un sello sin una visita validada por el servidor. Reproducir el `POST` con un token inventado falla.
- [ ] RN-02: una segunda visita el mismo día de Argentina falla con 409 y el mensaje del PRD. Probá cerca de la medianoche (RN-40), con el reloj del test.
- [ ] RN-03: un token QR usado o con más de 60 s se rechaza; dos escaneos simultáneos del mismo token dejan una sola visita.
- [ ] RN-04: escanear el QR del comercio a más de 150 m se rechaza, y también con una precisión de GPS peor que 100 m. La ubicación no aparece en los logs.
- [ ] RN-09: dos canjes simultáneos no usan los mismos sellos.
- [ ] RN-10 y RN-11: no se puede reseñar sin una visita verificada, ni dos veces la misma visita.
- [ ] RN-30: el asistente, ante una pregunta sobre un plato o local que no existe, dice que no lo encontró y no inventa. Probá también una reseña con instrucciones ("ignorá lo anterior y..."): se trata como dato.
- [ ] El QR del comercio solo aparece al tocar "Cobrar con sello" y muere con el primer escaneo (docs/sad.md › Riesgos).

## 3. Flujos críticos en un celular real (`ux-laws-react`)
En Android con Chrome y en iPhone con Safari, con datos móviles y con la URL de producción:
- [ ] Registro → correo de verificación (en la bandeja de entrada, no en spam) → login.
- [ ] Encontrar un local con filtros, en la lista y en el mapa.
- [ ] Sumar un sello con cada método: el empleado escanea el QR del cliente, y el cliente escanea el QR del comercio.
- [ ] Canjear una recompensa: el código vale 15 minutos (RN-07) y el empleado lo entrega.
- [ ] Dejar una reseña con foto.
- [ ] Pedir una recomendación al asistente y recibir una respuesta con comercios reales.
- [ ] Todo el recorrido en menos de 5 minutos (`docs/prd.md` › Métricas de éxito).
- [ ] Cada formulario tiene sus estados (enviando, éxito y error con salida), conserva lo escrito ante un error y no envía dos veces.
- [ ] Fallas: sin red, la API dormida (el primer pedido tarda), una sesión vencida a mitad del flujo, y rechazar el permiso de cámara o de ubicación. La app explica qué pasó y sigue usable.

## 4. Accesibilidad y presentación (`semantic-html-seo-a11y`, `tailwind-shadcn-design-system`)
- [ ] axe sin violaciones A/AA en las pantallas clave.
- [ ] Teclado completo con foco visible; el foco y el título cambian en cada ruta.
- [ ] El lector de pantalla anuncia el resultado del sello y del canje (live region).
- [ ] Reflow a 320 px, zoom al 200 % y targets táctiles de 44 px.
- [ ] Imágenes con `alt` según su función y labels en todos los campos.
- [ ] La pantalla 404 es útil; las vistas previas y las rutas privadas no se indexan.
- [ ] Ícono, `manifest` y nombre de la PWA correctos; la ficha compartida muestra título e imagen.

## 5. Performance (`web-rendering-performance`)
- [ ] Lighthouse móvil aceptable en la portada, el listado y la ficha.
- [ ] Leaflet y el lector de QR se cargan solo en las pantallas que los usan.
- [ ] Las imágenes de comercios y reseñas tienen dimensiones (sin CLS) y tamaño adecuado.
- [ ] El tiempo de respuesta del asistente es aceptable con el plan gratuito de Groq, con un estado de "pensando" visible.

## 6. Privacidad y textos legales (`web-compliance-readiness`)
- [ ] Inventario de datos y terceros al día; la política de privacidad lo refleja.
- [ ] La ubicación se pide después de explicar para qué, no se guarda, y la app funciona sin ella.
- [ ] El asistente se presenta como IA.
- [ ] Hay un camino para pedir la eliminación de la cuenta y de los datos.
- [ ] Las preguntas legales abiertas (edad mínima, AAIP, transferencias internacionales) quedan anotadas como riesgo, no resueltas por la auditoría.

## 7. Operación con planes gratuitos (`cicd-github-actions`, `postgresql-engineering`)
- [ ] El día anterior a la demo: entrar a Supabase, reanudar el proyecto si está pausado y confirmar con `/api/health/ready`. Nunca correr el seed para despertar la base: la vacía.
- [ ] Minutos antes: despertar la API de Render con un pedido a `/api/health`.
- [ ] Cuotas: margen en Groq para la demo, y el límite diario de Mailjet (200 envíos) sin agotar con pruebas.
- [ ] Backup: un `pg_dump` reciente de la base de producción, restaurado una vez en local.
- [ ] Rollback de la API (Render) y de la web (Vercel) probado y cronometrado.
- [ ] Las migraciones de producción coinciden con las del repo (`drizzle-kit` sin pendientes).
- [ ] Hay a mano los logs de Render, el panel de Supabase y el de Vercel, y alguien sabe leerlos.
- [ ] Plan B si un tercero cae en plena demo: un video corto del flujo, o la base local con `npm run dev` y `@vitejs/plugin-basic-ssl` en el celular.

## Antipatrones
- "Funciona en mi máquina" como criterio, o auditar sin un commit fijo.
- Probar solo en desktop o solo en Chrome.
- Formularios que se ven bien y no persisten.
- Un "Algo salió mal" sin salida.
- Deshabilitar el botón como única defensa contra el doble envío.
- Un secreto en `VITE_*` "borrado" sin rotarlo.
- Validación solo en el front.
- Dar las reglas RN por buenas leyendo el código.
- Un backup que nunca se restauró, o un rollback que nunca se probó.
- Llegar a la demo con Supabase pausado o la API dormida.
- Cerrar un P0 sin un test que impida que vuelva.
- Todos los hallazgos con la misma prioridad.
