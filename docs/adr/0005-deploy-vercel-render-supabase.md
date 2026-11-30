# 5. Despliegue en Vercel, Render y Supabase

Fecha: 2026-11-27
Estado: Aceptada

## Contexto
Todo debe funcionar en planes gratuitos y sin dominio propio. La API necesita un proceso que quede prendido, con el modelo de embeddings cargado en memoria.

## Opciones consideradas
1. Vercel (front) + Render (API) + Supabase (base y archivos)
2. Todo en Supabase, con la API en Edge Functions
3. Todo en Vercel, con la API como funciones serverless

## Decisión
Front en Vercel, API Express en un Web Service gratuito de Render, base de datos y archivos en Supabase, correos con Nodemailer y Gmail.

## Motivos
- Las Edge Functions de Supabase y las funciones de Vercel viven por pedido: el modelo de embeddings se cargaría en cada uno.
- Render corre un proceso de Node persistente gratis.
- Vercel reescribe `/api/*` hacia Render: un solo dominio para el navegador.

## Consecuencias
- (+) Costo cero.
- (−) Render apaga la API tras 15 min sin tráfico y tarda hasta un minuto en volver.
- (−) Sin dominio propio no se puede usar Resend para los correos.

## Nota (2026-11-30)
Se reemplaza Gmail por Mailjet para los correos. El plan gratuito de Render bloquea el tráfico SMTP saliente (puertos 25, 465 y 587; https://render.com/docs/free), así que Nodemailer con Gmail no funciona en producción.

Desde entonces:
- **Prueba y producción:** los mails de cuenta (verificación, recuperación de contraseña, bienvenida del dueño) salen por la **API HTTPS de Mailjet**, con `fetch` y sin SDK.
  - **Remitente:** sin dominio propio, el remitente es una dirección validada en Mailjet.
  - **Spam:** los mails pueden caer en spam, y la interfaz lo avisa.
  - **Plan gratuito:** 200 mails por día, de sobra para el curso.
- **Local:** sigue SMTP con Nodemailer hacia Mailpit.
- **Demo:** los usuarios de la demo se crean ya verificados.

Otros datos del plan gratuito que cambian las consecuencias:
- **Render:** 512 MB de RAM y 750 horas por mes compartidas entre servicios. El *pre-deploy command* no está disponible, así que las migraciones las aplica una persona (`docs/deployment.md`).
- **Supabase:** dos proyectos activos gratis, usados para el entorno de prueba y el de producción (ADR 0010).
- **Vercel:** las respuestas de un rewrite externo se cachean según `Cache-Control`. La API manda `no-store` en las respuestas privadas.
- **El supuesto de un "proceso que quede prendido"** vale solo mientras haya tráfico: la API se duerme, y el modelo se vuelve a cargar al despertar.
