export const DEACTIVATED_AUTHOR_NAME = 'Usuario dado de baja';

// El panel identifica a la persona sin exponer su apellido completo: "Sofía R." (RN-23).
export function toShortName(name: string, deactivatedAt: Date | null): string {
  if (deactivatedAt !== null) return DEACTIVATED_AUTHOR_NAME;
  const [first = '', ...rest] = name.trim().split(/\s+/u);
  const initial = rest.length > 0 ? [...rest.at(-1)!][0] : undefined;
  return initial ? `${first} ${initial.toLocaleUpperCase('es-AR')}.` : first;
}
