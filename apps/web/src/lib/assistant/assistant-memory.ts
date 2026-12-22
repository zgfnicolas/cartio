import type { AssistantAppliedPreference } from '@cartio/shared';

/** "sos vegano" → "Sos vegano": el texto de la API va en minúscula para armar frases. */
export function capitalizeLabel(label: string): string {
  return label.charAt(0).toLocaleUpperCase('es-AR') + label.slice(1);
}

/**
 * "Tuve en cuenta que sos vegano y evitás maní." Los textos salen del servidor (RN-30, RN-43): acá solo
 * se unen. Sin preferencias aplicadas no hay línea.
 */
export function formatAppliedPreferences(
  preferences: readonly Pick<AssistantAppliedPreference, 'label'>[] | undefined,
): string | undefined {
  const labels = (preferences ?? []).map(({ label }) => label.trim()).filter(Boolean);
  if (labels.length === 0) return undefined;
  const joined =
    labels.length === 1
      ? labels[0]
      : `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`;
  return `Tuve en cuenta que ${joined}.`;
}
