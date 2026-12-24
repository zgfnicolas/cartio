# Autorización

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

La fuente de verdad es `docs/roles.md`. Si una acción no está en la matriz, detenete y preguntá: lo que no está permitido explícitamente, se niega.

## Dos tipos de rol
| Tipo | Roles | Dónde vive | Cómo se chequea |
|---|---|---|---|
| Global | `customer`, `admin` | `users.role`, viaja en el JWT | `requireAuth`, `requireRole('admin')` |
| Por comercio | `owner`, `staff` | `merchant_members`, se consulta en cada pedido | `requireMembership(['owner', 'staff'])` con el `merchantId` del path |

```ts
// Política por comercio: el comercio sale del path validado, nunca del body
export const requireMembership = (roles: readonly MerchantRole[]): RequestHandler => async (req, _res, next) => {
  const merchantId = MerchantIdParam.parse(req.params.merchantId);
  const member = await deps.merchants.membership(req.user.id, merchantId); // si falla la base → error → se niega
  if (!member) return next(new NotFoundError('Comercio', merchantId));       // no revela que existe
  if (!roles.includes(member.role)) return next(new ForbiddenError('No tenés permiso en este comercio'));
  req.membership = member;
  next();
};
```
Cuándo es 404 y cuándo 403: si el usuario no tiene ninguna relación con el recurso, 404. Si es miembro del comercio pero su rol no alcanza (un empleado que quiere editar el menú), 403.

## Políticas como funciones puras
Las reglas que dependen del estado del recurso van en el servicio, como funciones testeables sin mocks:
```ts
export const politicaReview = {
  // RN-13: el autor puede editar durante las 48 h siguientes a publicar
  edit: (u: Principal, r: Review, now: Date) =>
    r.userId === u.id && now.getTime() - r.createdAt.getTime() <= 48 * 3_600_000,
  respond: (m: Membership | null, r: Review) => m?.merchantId === r.merchantId && m.role === 'dueño',
} satisfies Record<string, (...args: never[]) => boolean>;
```
Reglas especiales de `docs/roles.md` que suelen olvidarse:
- Un empleado no puede confirmar su propia visita como cliente en el comercio donde trabaja.
- En el modo caja, el comercio sale de la ruta y se valida contra la membresía.
- Un cliente solo ve y opera sus propios sellos, canjes, visitas y reseñas.

## Listados: filtrar en la consulta
```ts
// ✗ traer todo y filtrar en memoria: conteos que filtran datos, paginación rota, costo
// ✓ la política es una condición de la consulta
const rows = await tx.select().from(redemptions)
  .where(and(eq(redemptions.merchantId, req.membership.merchantId), eq(redemptions.status, 'pending')))
  .orderBy(desc(redemptions.createdAt)).limit(limit + 1);
```

## Privado por defecto, verificado por test
```ts
it('toda ruta no declarada pública exige token', async () => {
  for (const route of listRoutes(ctx.app).filter((r) => !PUBLIC_ROUTES.has(`${r.method} ${r.path}`))) {
    const res = await request(ctx.app)[route.method](examplePath(route.path));
    expect([401, 404]).toContain(res.status);
  }
});
```
`PUBLIC_ROUTES` es una lista explícita y corta: health, login, registro, refresh, recuperación y las lecturas públicas de comercios, menús y reseñas.

## Cambios de permisos
- Quitar un empleado tiene efecto en el próximo pedido, porque la membresía se consulta siempre.
- Bajar a un admin, desactivar un usuario o cambiar la contraseña: revocar sus sesiones (refresh). El access vigente vence en 15 min como máximo. Si hace falta corte inmediato para admins, `requireRole('admin')` puede releer el rol desde la base.
