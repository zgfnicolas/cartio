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
