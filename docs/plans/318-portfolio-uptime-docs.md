# Plan #318: documentar el modo portfolio (API de producción siempre despierta)

Ticket #318 (después del cierre de la devolución del curso). Rama `docs/318-modo-portfolio`. PR hacia `develop` con `Closes #318`.

## Decisiones

- **Solo producción consume horas:** Render gratis da 750 h por mes compartidas por todos los servicios del workspace. Una API 24 h son 744 h en un mes de 31 días, así que `cartio-api-dev` se suspende (no se borra) mientras dure el modo.
- **Monitor externo, no el cron de GitHub:** el workflow `render-keepalive.yml` corrió 2 veces en un día en lugar de cada 10 minutos, y GitHub desactiva los workflows programados tras 60 días sin actividad. Queda como respaldo y no se modifica (tocar CI pide confirmación aparte).
- **Qué no se afirma como hecho:** que el ping evite la pausa de Supabase, que Render no cambie el plan gratuito o que no reinicie la instancia. Se documentan como riesgos o como cosas a confirmar en el panel.
- **Lo que hace la persona dueña:** suspender la API de prueba en Render y crear el chequeo en el monitor. Este ticket solo deja la guía.

## Fases

1. **Documento.** Sección "Modo portfolio" en `docs/deployment.md`, con un puntero desde la lista de entornos.
2. **Registro.** `CHANGELOG.md`.
3. **Cierre.** Prettier y `agents:check`.

## Aceptación

- La guía explica cómo dejar producción despierta 24 h sin pasar las 750 horas, cómo volver atrás y qué deja de funcionar mientras tanto.
- Después de la primera semana, el consumo de horas en el panel de Render se mantiene por debajo de 750.

## Fuera de alcance

Cambiar el workflow de keepalive y pasar a un plan pago.
