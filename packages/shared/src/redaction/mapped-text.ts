// Texto normalizado con el mapa de vuelta al original (#322, R5). Se detecta sobre la copia
// normalizada y se reemplaza sobre el original, así la reseña publicada conserva su redacción,
// sus tildes y sus mayúsculas, y solo cambia lo tachado.
export type MappedText = {
  text: string;
  /** Para cada unidad de `text`, dónde empieza en el original. */
  starts: number[];
  /** Para cada unidad de `text`, dónde termina en el original (exclusivo). */
  ends: number[];
};

// Caracteres invisibles que alguien puede meter dentro de un número o de un mail para que no se detecte.
const INVISIBLE = new RegExp('[\\u00AD\\u200B-\\u200F\\u2060\\uFEFF]', 'u');
const DASHES = new RegExp('[\\u2010-\\u2015\\u2212]', 'u');

/** NFKC por carácter (los dígitos de ancho completo pasan a normales) y sin caracteres invisibles. */
export function fromOriginal(original: string): MappedText {
  const mapped: MappedText = { text: '', starts: [], ends: [] };
  let index = 0;
  for (const character of original) {
    const length = character.length;
    const normalized = INVISIBLE.test(character)
      ? ''
      : DASHES.test(character)
        ? '-'
        : character.normalize('NFKC');
    for (const unit of normalized) {
      for (let offset = 0; offset < unit.length; offset += 1) {
        mapped.starts.push(index);
        mapped.ends.push(index + length);
      }
      mapped.text += unit;
    }
    index += length;
  }
  return mapped;
}

/**
 * Reemplaza cada coincidencia de `pattern` (global) conservando el mapa: lo que sale del reemplazo
 * apunta al tramo completo del original que cubría la coincidencia.
 */
export function rewrite(
  mapped: MappedText,
  pattern: RegExp,
  replacement: (match: RegExpExecArray) => string,
): MappedText {
  const result: MappedText = { text: '', starts: [], ends: [] };
  let cursor = 0;
  for (const match of mapped.text.matchAll(pattern)) {
    if (match[0].length === 0) continue;
    const from = match.index;
    const to = from + match[0].length;
    const copyUntil = (end: number) => {
      result.text += mapped.text.slice(cursor, end);
      result.starts.push(...mapped.starts.slice(cursor, end));
      result.ends.push(...mapped.ends.slice(cursor, end));
    };
    copyUntil(from);
    const text = replacement(match);
    const start = mapped.starts[from] ?? 0;
    const end = mapped.ends[to - 1] ?? start;
    for (let position = 0; position < text.length; position += 1) {
      result.starts.push(start);
      result.ends.push(end);
    }
    result.text += text;
    cursor = to;
  }
  result.text += mapped.text.slice(cursor);
  result.starts.push(...mapped.starts.slice(cursor));
  result.ends.push(...mapped.ends.slice(cursor));
  return result;
}

/** Tramo del original que corresponde a [start, end) del texto normalizado. */
export function toOriginalSpan(mapped: MappedText, start: number, end: number): [number, number] {
  const from = mapped.starts[start] ?? 0;
  const to = mapped.ends[Math.max(start, end - 1)] ?? from;
  return [from, Math.max(from, to)];
}

/**
 * Deshace ofuscaciones comunes sobre la copia normalizada: "juan arroba gmail punto com",
 * "(at)", "(dot)" y letras por números dentro de un número ("11-5O55-1234").
 */
export function normalizeForDetection(original: string): MappedText {
  let mapped = fromOriginal(original);
  mapped = rewrite(
    mapped,
    /\s*(?:\barroba\b|\(at\)|\[at\]|\{at\})\s*(?=[\p{L}\p{N}-]+\s*(?:\.|\bpunto\b|\(dot\)|\[dot\]))/giu,
    () => '@',
  );
  mapped = rewrite(
    mapped,
    /\s*(?:\bpunto\b|\(dot\)|\[dot\])\s*(?=(?:com|net|org|ar|edu|gov|info|io|co|me|app|tv|ly)\b)/giu,
    () => '.',
  );
  mapped = rewrite(mapped, /(?<=\d[.-]?)[oO](?=[.-]?\d)/gu, () => '0');
  mapped = rewrite(mapped, /(?<=\d[.-]?)[lI|](?=[.-]?\d)/gu, () => '1');
  return mapped;
}
