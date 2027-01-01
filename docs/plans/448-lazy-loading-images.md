# #448 (21.5): carga diferida e imágenes livianas

Sub-issue del spec #443. Solo web y documentación: sin API, sin migración y sin dependencias nuevas.

## Cambios
- `app/page.tsx` arma la portada según la cookie indicadora de sesión (ADR 0014).
- Fotos editoriales en WebP, dos tamaños, con `srcSet` (`lib/images/editorial.ts`); las de abajo, en diferido.
- `gsap` al desplazarse (`components/motion/on-scroll-near.ts`); nunca con "reducir movimiento".
- Cartón de ejemplo al acercarse (`lib/observe-near.ts`) y conversación del asistente al abrirlo.
- `lib/use-lazy-component.ts`: si una descarga falla no se cae la app; el asistente avisa y deja reintentar.
- Esqueletos de destacados con los mismos títulos y diez tarjetas por lista.

## Verificación
- `e2e/loading.spec.ts`: HTML del servidor, pedidos diferidos y CLS menor a 0,1 con la API lenta.
- `npm run lint:changed`, `npm run typecheck -w apps/web`, `npm run test:web:changed`.

## Medición (portada como visitante, API simulada, 31/12/2026)
Lighthouse 12, móvil, en la misma máquina. Antes es `develop`; después, esta rama.

| Medida | Antes | Después |
| --- | --- | --- |
| LCP con la limitación aplicada (`--throttling-method=devtools`), tres corridas | 5,7 a 5,8 s | 2,2 a 2,4 s |
| LCP en el modo simulado (por defecto) | 4,8 a 4,9 s | 4,0 a 4,5 s |
| Peso total | 1.978 KiB | 463 KiB |
| CLS | 0,022 | 0,022 |

**Criterio (decidido el 31/12/2026):** RNF-03 se mide con la limitación aplicada de verdad. El modo simulado sigue por encima de 2,5 s; incluso bloqueando el script más grande daba 3,5 s. El margen es chico (0,1 s) y depende de la máquina.

### Cómo repetirla
La API simulada son los datos de `e2e/public-api.ts`, servidos bajo `/api` por un proxy local que
reenvía el resto a `next start` (`API_ORIGIN` apunta a ese proxy). No está en el repo. Sobre la
portada compilada se corre:

```bash
npx lighthouse@12 http://localhost:5174/ --only-categories=performance --form-factor=mobile --throttling-method=devtools
```
