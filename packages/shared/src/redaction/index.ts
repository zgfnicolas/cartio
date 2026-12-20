// Anonimización de texto libre (#322, RN-42). Módulo puro, sin dependencias: lo usan la API (al
// guardar, al leer y en el backfill) y los tests. Los datos estructurados (mail, teléfono, documento,
// tarjeta, enlace y usuario) se detectan por su forma; los nombres y las direcciones, por contexto y
// listas: son de mejor esfuerzo y su recall se informa, no se promete (R6).
import { DETECTORS, protectedSpansFor, type RedactionKind, type Span } from './detectors.ts';
import { normalizeForDetection, toOriginalSpan } from './mapped-text.ts';

export { passesLuhn, isValidCuit, type RedactionKind } from './detectors.ts';

/**
 * Versión de las reglas. Subirla después de mejorar un detector reprocesa todo lo guardado con una
 * versión menor, sin migración (R3).
 */
export const REDACTION_VERSION = 1;

export const REDACTION_LABELS: Record<RedactionKind, string> = {
  email: '[email]',
  phone: '[teléfono]',
  link: '[enlace]',
  user: '[usuario]',
  document: '[documento]',
  card: '[tarjeta]',
  address: '[dirección]',
  name: '[nombre]',
};

export type RedactionOptions = {
  /** Nombres de comercios y platos del catálogo: no son datos personales y no se tachan (R6). */
  exceptions?: readonly string[];
};

export type RedactionResult = {
  /** El texto con cada dato personal reemplazado por su etiqueta. */
  text: string;
  /** Cuántos hallazgos hubo de cada tipo. Nunca guarda el valor encontrado (R10). */
  findings: Partial<Record<RedactionKind, number>>;
  redacted: boolean;
};

type Hit = { kind: RedactionKind; start: number; end: number };

const overlaps = (candidate: Span, hits: readonly Span[]) =>
  hits.some((hit) => candidate.start < hit.end && hit.start < candidate.end);

export function redact(input: string, options: RedactionOptions = {}): RedactionResult {
  const mapped = normalizeForDetection(input);
  const protectedSpans = protectedSpansFor(mapped.text, options.exceptions ?? []);

  const hits: Hit[] = [];
  for (const detector of DETECTORS) {
    for (const found of detector.find(mapped.text, { protectedSpans })) {
      if (found.end > found.start && !overlaps(found, hits))
        hits.push({ kind: detector.kind, ...found });
    }
  }
  if (hits.length === 0) return { text: input, findings: {}, redacted: false };

  // Al original, ordenados y sin solaparse (dos tramos normalizados pueden tocar el mismo carácter).
  const spans = hits
    .map((hit) => ({ kind: hit.kind, range: toOriginalSpan(mapped, hit.start, hit.end) }))
    .toSorted((first, second) => first.range[0] - second.range[0]);
  const findings: Partial<Record<RedactionKind, number>> = {};
  let text = '';
  let cursor = 0;
  for (const { kind, range } of spans) {
    if (range[0] < cursor) continue;
    text += input.slice(cursor, range[0]) + REDACTION_LABELS[kind];
    cursor = range[1];
    findings[kind] = (findings[kind] ?? 0) + 1;
  }
  text += input.slice(cursor);
  return { text, findings, redacted: true };
}

/** `true` si el texto todavía tiene algo que los detectores tacharían. Sirve para los tests de defensa. */
export function containsPersonalData(text: string, options: RedactionOptions = {}): boolean {
  return redact(text, options).redacted;
}

/** "Nombre I." para mostrar al autor de una reseña: nombre de pila e inicial del apellido (R9). */
export function publicAuthorName(fullName: string | null | undefined): string {
  const words = (fullName ?? '').trim().split(/\s+/u).filter(Boolean);
  const first = words[0];
  if (!first) return 'Cliente';
  const capitalize = (word: string) =>
    word.slice(0, 1).toLocaleUpperCase('es-AR') + word.slice(1).toLocaleLowerCase('es-AR');
  const last = words.length > 1 ? words.at(-1) : undefined;
  const initial = last?.slice(0, 1).toLocaleUpperCase('es-AR');
  return initial ? `${capitalize(first)} ${initial}.` : capitalize(first);
}
