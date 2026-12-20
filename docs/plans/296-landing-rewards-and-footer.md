# Plan #296: mejorar landing, recompensas en tarjetas, barra superior y pie de página

Ticket #296. Rama `feat/296-mejora-landing-y-footer` desde `develop`. PR hacia `develop` con `Closes #296` y `Refs: RNF-05, RN-26`.

## Decisiones

- **Recompensa destacada en los listados públicos (`featuredReward`):**
  - Se suma `featuredReward: merchantFeaturedRewardSchema.nullable().optional()` (`{ name, stampCost }`) en `merchantCardFields`, cubriendo tanto `GET /api/v1/merchants` como `POST /api/v1/merchants/nearby`.
  - La API resuelve por lote en una sola consulta con `inArray` sobre `rewards` (`active = true` y producto asociado con `archivedAt IS NULL`, `RN-26`) sin N+1, eligiendo para cada comercio la recompensa de menor `stampCost` (desempate por `createdAt ASC`, `id ASC`).
- **Presentación para visitantes (`Persuade`) sin fricción para usuarios con sesión (`Operate`):**
  - Las bandas de presentación en `/` (Hero compacto con vista previa del cartón de sellos y CTAs `"Probar demo en un clic"` / `"Sumá tu comercio"`, `"Cómo funciona"` y `"Para comercios gastronómicos"`) se muestran **únicamente** cuando `status === 'visitor'`. Mientras `status === 'checking'` o con sesión iniciada se muestra directo el directorio `Comercios`, evitando parpadeos o saltos de layout.
- **Descubribilidad en barra superior y pie renovado:**
  - `TopNav` (escritorio, para visitantes) suma enlaces directos a `"Sumá tu comercio"` y `"Probar demo"` (solo si `NEXT_PUBLIC_DEMO_MODE=true`) junto a `"Ingresar"`.
  - `AppFooter` se organiza en 4 columnas (marca + quiénes somos, explorar, comercios y demo, legal y contacto) manteniendo accesibilidad WCAG 2.2 AA (`min-h-11`, `aria-current`, lista accesible).

## Fases

1. **Contrato compartido (`packages/shared`) (hecha).** `merchantFeaturedRewardSchema`, `MerchantFeaturedReward` y `featuredReward` opcional en `merchantCardFields` (`merchants-listing.ts` + `index.ts` + tests).
2. **API (`apps/api`) (hecha).** Consulta por lote con `inArray` de la recompensa activa destacada por comercio reutilizada en `merchants-listing` y `merchants-nearby` + tests unitarios.
3. **Web (`apps/web`) (hecha).** Secciones de landing para visitantes, badge `reward` en `MerchantCard`, accesos para visitantes en `TopNav`, `AppFooter` en 4 columnas y tests de comportamiento + `axe-core`.
4. **Cierre (hecha).** Actualizar `docs/screens.md`, `docs/design.md`, `docs/sad.md` y `CHANGELOG.md`, completar la verificación de los workspaces y `/evaluate` antes de commit, push y PR.

## Resolución de observaciones de `/evaluate`

- El contrato de `featuredReward` limita `stampCost` de 1 a 50 según RN-26; el test compartido rechaza 51 y verifica el campo opcional.
- La carga en lote tiene un test unitario que valida filtros, join, orden y elección del menor costo, además de una prueba de integración en `apps/api/test/integration/merchant-listing.test.ts` para PostgreSQL efímero.
- El footer comparte con la navegación la audiencia posible por estado de sesión y rol. El administrador no ve el asistente ni enlaces exclusivos de clientes; durante la recuperación solo aparecen enlaces comunes.
- La documentación aclara que `lime` también marca la recompensa destacada activa y que no implica saldo suficiente. El enlace de demo del header queda azul para que el Hero conserve la acción Primaria del primer pantallazo.
- Se excluyeron el reformateo ajeno a #296 de `CREDITS.md` y la caché local de Impeccable.

## Verificación de cierre

- Pasaron `npm run typecheck -w packages/shared`, `npm run typecheck -w apps/api`, `npm run typecheck -w apps/web`, `npm run lint:changed`, `npm run test:api:unit` (93 archivos, 819 tests), `npm run test:web:changed` (177 tests y 1 pendiente), `npm test -w apps/api` con Testcontainers (131 archivos, 1179 tests y 1 omitido), `npm run build -w apps/web` y `git diff --check`.
- La landing se capturó en 1440×900 y 390×844. En ambas se ve el propósito y el CTA de comercios; el Hero mantiene la acción naranja. El enlace "Probar demo" depende de `NEXT_PUBLIC_DEMO_MODE` y tiene cobertura automatizada.
- La prueba de integración RN-26 se ejecutó contra PostgreSQL efímero de Testcontainers; el contenedor de prueba se limpió al finalizar.

## Resultado de `/evaluate`

Arquitectura, reglas de negocio, documentación, seguridad, alcance y tests: **OK**, sin hallazgos pendientes. Las observaciones medias de las revisiones anteriores quedaron resueltas con cobertura directa de RN-26, enlaces del footer filtrados por audiencia y documentación de `lime`/jerarquía de CTA actualizada.
