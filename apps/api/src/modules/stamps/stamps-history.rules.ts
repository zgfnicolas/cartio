import { DEACTIVATED_AUTHOR_NAME } from '../reviews/reviews-public.rules.ts';

// El panel identifica a la persona sin exponer su apellido completo: "Sofía R.".
export function toShortName(name: string, deactivatedAt: Date | null): string {
  if (deactivatedAt !== null) return DEACTIVATED_AUTHOR_NAME;
  const [first = '', ...rest] = name.trim().split(/\s+/u);
  const initial = rest.length > 0 ? [...rest.at(-1)!][0] : undefined;
  return initial ? `${first} ${initial.toLocaleUpperCase('es-AR')}.` : first;
}
