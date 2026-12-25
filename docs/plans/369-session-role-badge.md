# Plan #369 · Etiqueta con el rol de la sesión

## Problema
Dueño y empleado son clientes con membresía: ven la barra del cliente y nada les indica su rol.

## Decisiones
- `sessionRoleFor` (web) decide: admin por rol global (RN-27); si no, dueño, empleado o cliente según las membresías. Sin datos, no se muestra nada.
- La etiqueta va al lado del enlace al perfil y no adentro: un enlace no puede contener otro. Por eso el `aria-label` del perfil no cambia.
- Escritorio: barra superior. Celular: tarjeta del perfil.

## Fases
Una sola: función y hook, `RoleBadge`, barra, perfil, tests y documentación.

## Verificación
Typecheck de `web`, lint de lo cambiado y tests de navegación, perfil y verificación de email.

## Fuera de alcance
Cambios en la API y en los paneles, que ya dicen el rol.
