# Autorización

La fuente de verdad es `docs/roles.md`. Si una acción no está en la matriz, detenete y preguntá: lo que no está permitido explícitamente, se niega.

## Dos tipos de rol
| Tipo | Roles | Dónde vive | Cómo se chequea |
|---|---|---|---|
| Global | `cliente`, `admin` | `usuarios.rol`, viaja en el JWT | `requireAuth`, `requireRole('admin')` |
| Por comercio | `dueño`, `empleado` | `miembros_comercio`, se consulta en cada pedido | `requireMembership(['dueño', 'empleado'])` con el `comercioId` del path |

```ts
// Política por comercio: el comercio sale del path validado, nunca del body
export const requireMembership = (roles: readonly RolComercio[]): RequestHandler => async (req, _res, next) => {
  const comercioId = ComercioIdParam.parse(req.params.comercioId);
  const miembro = await deps.comercios.membresia(req.usuario.id, comercioId); // si falla la base → error → se niega
  if (!miembro) return next(new NotFoundError('Comercio', comercioId));       // no revela que existe
  if (!roles.includes(miembro.rol)) return next(new ForbiddenError('No tenés permiso en este comercio'));
  req.membresia = miembro;
  next();
};
```
Cuándo es 404 y cuándo 403: si el usuario no tiene ninguna relación con el recurso, 404. Si es miembro del comercio pero su rol no alcanza (un empleado que quiere editar el menú), 403.

## Políticas como funciones puras
Las reglas que dependen del estado del recurso van en el servicio, como funciones testeables sin mocks:
```ts
export const politicaResena = {
  // RN-13: el autor puede editar durante las 48 h siguientes a publicar
  editar: (u: Principal, r: Resena, ahora: Date) =>
    r.usuarioId === u.id && ahora.getTime() - r.creadaEn.getTime() <= 48 * 3_600_000,
  responder: (m: Membresia | null, r: Resena) => m?.comercioId === r.comercioId && m.rol === 'dueño',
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
const filas = await tx.select().from(canjes)
  .where(and(eq(canjes.comercioId, req.membresia.comercioId), eq(canjes.estado, 'pendiente')))
  .orderBy(desc(canjes.creadoEn)).limit(limite + 1);
```

## Privado por defecto, verificado por test
```ts
it('toda ruta no declarada pública exige token', async () => {
  for (const ruta of listarRutas(ctx.app).filter((r) => !RUTAS_PUBLICAS.has(`${r.metodo} ${r.path}`))) {
    const res = await request(ctx.app)[ruta.metodo](ejemploDePath(ruta.path));
    expect([401, 404]).toContain(res.status);
  }
});
```
`RUTAS_PUBLICAS` es una lista explícita y corta: health, login, registro, refresh, recuperación y las lecturas públicas de comercios, menús y reseñas.

## Cambios de permisos
- Quitar un empleado tiene efecto en el próximo pedido, porque la membresía se consulta siempre.
- Bajar a un admin, desactivar un usuario o cambiar la contraseña: revocar sus sesiones (refresh). El access vigente vence en 15 min como máximo. Si hace falta corte inmediato para admins, `requireRole('admin')` puede releer el rol desde la base.
