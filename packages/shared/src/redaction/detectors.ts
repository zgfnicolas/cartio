// Detectores de datos personales (#322). Cada uno recibe el texto ya normalizado y devuelve tramos
// [start, end). Todas las expresiones son lineales: sin cuantificadores anidados, con límites por
// la forma del dato y con lookbehind para que un tramo que no empieza bien falle en el acto (R11).
import { fold, isAmbiguousName, isFirstName, isNotAName } from './names.ts';

export type RedactionKind =
  'email' | 'link' | 'user' | 'card' | 'document' | 'phone' | 'address' | 'name';

export type Span = { start: number; end: number };
export type DetectionContext = {
  /** Tramos que no se tocan: nombres de comercios y platos del catálogo (R6). */
  protectedSpans: readonly Span[];
};
export type Detector = {
  kind: RedactionKind;
  find(text: string, context: DetectionContext): Span[];
};

const span = (start: number, end: number): Span => ({ start, end });

// --- email y enlaces ---------------------------------------------------------------------------
const EMAIL = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;

const URL_WITH_SCHEME = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/giu;
const BARE_DOMAIN =
  /(?<![\p{L}\p{N}@._-])(?:[\p{L}\p{N}-]+\.)+(?:com|net|org|edu|gov|info|io|co|me|app|tv|ly|ar)\b(?:\/[^\s<>"')\]]*)?/giu;

const emailDetector: Detector = {
  kind: 'email',
  find: (text) =>
    [...text.matchAll(EMAIL)].map((match) => span(match.index, match.index + match[0].length)),
};

const linkDetector: Detector = {
  kind: 'link',
  find: (text) =>
    [...text.matchAll(URL_WITH_SCHEME), ...text.matchAll(BARE_DOMAIN)].map((match) =>
      span(match.index, match.index + match[0].replace(/[.,;:!?]+$/u, '').length),
    ),
};

// --- usuario de red social ---------------------------------------------------------------------
const AT_USER = /(?<![\p{L}\p{N}_.@])@[\p{L}\p{N}_.]{3,30}/gu;
const LABELED_USER =
  /\b(?:ig|insta(?:gram)?|tw(?:itter)?|fb|face(?:book)?|tik\s?tok|snap(?:chat)?)\s*(?::|=|\bes\b)\s*@?([\p{L}\p{N}_.]{3,30})/dgiu;

const userDetector: Detector = {
  kind: 'user',
  find(text) {
    const found: Span[] = [];
    for (const match of text.matchAll(AT_USER)) {
      found.push(span(match.index, match.index + match[0].replace(/\.+$/u, '').length));
    }
    for (const match of text.matchAll(LABELED_USER)) {
      const group = match.indices?.[1];
      if (group)
        found.push(span(group[0], group[0] + (match[1] ?? '').replace(/\.+$/u, '').length));
    }
    return found;
  },
};

// --- tarjeta (Luhn) ------------------------------------------------------------------------------
const CARD_CANDIDATE = /(?<![\d+])(?:\d[ -]?){12,18}\d(?!\d)/gu;

export function passesLuhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let value = Number(digits[index]);
    if (double) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
    double = !double;
  }
  return sum % 10 === 0;
}

const cardDetector: Detector = {
  kind: 'card',
  find(text) {
    const found: Span[] = [];
    for (const match of text.matchAll(CARD_CANDIDATE)) {
      const digits = match[0].replace(/\D/gu, '');
      // Primer dígito de una marca (3 a 6) y largo de tarjeta; un +54 9 11... (13 dígitos) no es una.
      if (digits.length < 13 || digits.length > 19 || !/^[3-6]/u.test(digits)) continue;
      if (digits.startsWith('54') && digits.length <= 13) continue;
      if (passesLuhn(digits)) found.push(span(match.index, match.index + match[0].length));
    }
    return found;
  },
};

// --- documento (CUIT/CUIL, DNI) -----------------------------------------------------------------
const CUIT = /(?<!\d)(?:20|23|24|27|30|33|34)[- .]?\d{8}[- .]?\d(?!\d)/gu;
const CUIT_WITH_CONTEXT = /\bcu[ií][tl]\b\.?\s*(?:n[°ºo.]*)?\s*:?\s*(\d[\d .-]{8,12}\d)/dgiu;
const DNI_WITH_CONTEXT =
  /\b(?:d\.?\s?n\.?\s?i\.?|documento|doc\.)\s*(?:n[°ºo.]*\s*)?[:#-]?\s*(\d{1,2}(?:[. ]?\d{3}){2}|\d{7,8})(?!\d)/dgiu;
// 2 dígitos + 3 + 3 con puntos: un DNI. Un precio no llega a 8 dígitos en esta app.
const DNI_DOTTED = /(?<![\d.])\d{2}\.\d{3}\.\d{3}(?![\d.])/gu;

/** Dígito verificador del CUIT/CUIL (módulo 11). */
export function isValidCuit(digits: string): boolean {
  if (!/^\d{11}$/u.test(digits)) return false;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((total, weight, index) => total + weight * Number(digits[index]), 0);
  const remainder = 11 - (sum % 11);
  if (remainder === 10) return false;
  return (remainder === 11 ? 0 : remainder) === Number(digits[10]);
}

const documentDetector: Detector = {
  kind: 'document',
  find(text) {
    const found: Span[] = [];
    for (const match of text.matchAll(CUIT)) {
      if (isValidCuit(match[0].replace(/\D/gu, ''))) {
        found.push(span(match.index, match.index + match[0].length));
      }
    }
    for (const pattern of [CUIT_WITH_CONTEXT, DNI_WITH_CONTEXT]) {
      for (const match of text.matchAll(pattern)) {
        const group = match.indices?.[1];
        if (group) found.push(span(group[0], group[1]));
      }
    }
    for (const match of text.matchAll(DNI_DOTTED)) {
      found.push(span(match.index, match.index + match[0].length));
    }
    return found;
  },
};

// --- teléfono argentino --------------------------------------------------------------------------
const PHONE_CANDIDATE = /(?<![\d$])(?:\+\s?)?\(?\d[\d ().-]{5,20}\d(?!\d)/gu;
// Sin disparador, un número de 7 u 8 dígitos no es un teléfono (podría ser un total o un id).
const PHONE_CONTEXT =
  /(?:cel(?:u|ular)?|tel(?:[eé]fono|\.)?|whats?\s?app|wsp|wpp|llam\w*|n[uú]mero|contact\w*|m[oó]vil|fijo|al)\W{0,3}(?:es\W{0,3})?$/iu;
const NOT_A_PHONE_AFTER =
  /^\s*(?:pesos|ars|%|kg|gr?|ml|cm|m2|hs|horas|min|minutos|personas|km|mts?|metros|cuadras|unidades|porciones)\b/iu;

function isPhone(candidate: string, before: string, after: string): boolean {
  if (/^\d{1,3}(?:\.\d{3})+$/u.test(candidate)) return false; // 15.000: un precio
  if (/^\d{1,2}[:.]\d{2}$/u.test(candidate)) return false; // 21:30: una hora
  // 12.000-15.000: un rango de precios; cada tramo es un número con puntos de miles.
  if (candidate.split(/[\s-]+/u).every((part) => /^\d{1,3}(?:\.\d{3})+$/u.test(part))) return false;
  if (/\$\s*$/u.test(before) || NOT_A_PHONE_AFTER.test(after)) return false;

  const hasPlus = candidate.trimStart().startsWith('+');
  let digits = candidate.replaceAll(/\D/gu, '');
  if (digits.startsWith('54') && (hasPlus || digits.length >= 12)) digits = digits.slice(2);
  if (digits.startsWith('9') && digits.length === 11) digits = digits.slice(1);
  if (digits.startsWith('0')) digits = digits.slice(1);

  // Área (2 a 4 dígitos) + abonado: 10 dígitos en total.
  if (digits.length === 10 && /^[1-3]/u.test(digits)) return true;
  // Con el 15 de celular: área + 15 + abonado, y el área más el abonado suman 10.
  const withFifteen = /^(\d{2,4})15(\d{6,8})$/u.exec(digits);
  if (withFifteen && (withFifteen[1]?.length ?? 0) + (withFifteen[2]?.length ?? 0) === 10)
    return true;
  // Solo el abonado: hace falta que la frase diga que es un teléfono.
  if ((digits.length === 7 || digits.length === 8) && PHONE_CONTEXT.test(before.slice(-30))) {
    return true;
  }
  return false;
}

const phoneDetector: Detector = {
  kind: 'phone',
  find(text) {
    const found: Span[] = [];
    for (const match of text.matchAll(PHONE_CANDIDATE)) {
      const end = match.index + match[0].length;
      if (isPhone(match[0], text.slice(0, match.index), text.slice(end, end + 20))) {
        found.push(span(match.index, end));
      }
    }
    return found;
  },
};

// --- dirección personal --------------------------------------------------------------------------
const ADDRESS_TRIGGER =
  /\b(?:vivo|vivimos|viv[ií]a|resido|mi casa|mi domicilio|mi direcci[oó]n|domicilio|me mud[eé] a|entreguen en|env[ií]en a|mand[aá]len a)\b\s*(?:es\s+|est[aá]\s+|queda\s+)?(?:en\s+|:\s*)?(?:(?:la|el)\s+)?/giu;
const STREET_TYPE = '(?:calle|av\\.?|avenida|pasaje|pje\\.?|bv\\.?|bulevar|ruta|diagonal)';
const STREET_TAIL =
  '(?:\\s*,?\\s*(?:piso|pb|depto\\.?|dpto\\.?|dto\\.?)\\s*\\w{1,3}|\\s*[ºo°]\\s*\\w)?';
// Con tipo de calle ("calle san martín 123") alcanza cualquier palabra; sin él, las palabras de la
// calle tienen que venir con mayúscula, para no tachar "vivo en Corrientes y vengo 2 veces".
const STREET_CAPITALIZED = new RegExp(
  `\\p{Lu}[\\p{L}.']*(?:\\s+(?:de\\s+|del\\s+|la\\s+)?\\p{Lu}[\\p{L}.']*){0,2}?\\s+\\d{1,5}${STREET_TAIL}`,
  'uy',
);
const STREET_WITH_TYPE = new RegExp(
  `${STREET_TYPE}\\s+[\\p{L}][\\p{L}.']*(?:\\s+(?:de\\s+|del\\s+|la\\s+)?[\\p{L}][\\p{L}.']*){0,2}?\\s+\\d{1,5}${STREET_TAIL}`,
  'iuy',
);

const addressDetector: Detector = {
  kind: 'address',
  find(text) {
    const found: Span[] = [];
    for (const trigger of text.matchAll(ADDRESS_TRIGGER)) {
      const from = trigger.index + trigger[0].length;
      for (const pattern of [STREET_WITH_TYPE, STREET_CAPITALIZED]) {
        pattern.lastIndex = from;
        const match = pattern.exec(text);
        if (match) {
          found.push(span(from, from + match[0].length));
          break;
        }
      }
    }
    return found;
  },
};

// --- nombre de persona (mejor esfuerzo) ------------------------------------------------------------
const NAME_TRIGGER =
  /\b(?:me atendi[óo]|nos atendi[óo]|atendi[óo]|atendid[oa] por|la moza|el mozo|la mesera|el mesero|el cajero|la cajera|el chico|la chica|la señora|el señor|el due[ñn]o|la due[ñn]a|la encargada|el encargado|pregunten por|pregunt[aá] por|pidan por|pedile a|hablen con|gracias a|se llama|me llamo|mi nombre es|soy)\s+/giu;
const CAPITALIZED_WORD = /\p{Lu}\p{Ll}+/uy;
const ANY_WORD = /\p{L}+/uy;
const CAPITALIZED_WORDS = /\p{Lu}\p{Ll}+/gu;

const overlaps = (candidate: Span, spans: readonly Span[]) =>
  spans.some((other) => candidate.start < other.end && other.start < candidate.end);

function nameAfterTrigger(text: string, from: number, context: DetectionContext): Span | undefined {
  CAPITALIZED_WORD.lastIndex = from;
  const first = CAPITALIZED_WORD.exec(text);
  if (first) {
    const firstSpan = span(from, from + first[0].length);
    if (isNotAName(first[0]) || overlaps(firstSpan, context.protectedSpans)) return undefined;
    // Apellido: otra palabra con mayúscula pegada al nombre.
    CAPITALIZED_WORD.lastIndex = firstSpan.end + 1;
    const surname = /^\s/u.test(text.slice(firstSpan.end, firstSpan.end + 1))
      ? CAPITALIZED_WORD.exec(text)
      : null;
    if (surname && !isNotAName(surname[0])) {
      const full = span(from, firstSpan.end + 1 + surname[0].length);
      if (!overlaps(full, context.protectedSpans)) return full;
    }
    return firstSpan;
  }
  // En minúsculas solo si es un nombre de pila conocido y no ambiguo ("me atendió martín").
  ANY_WORD.lastIndex = from;
  const lower = ANY_WORD.exec(text);
  if (lower && isFirstName(lower[0]) && !isAmbiguousName(lower[0])) {
    const lowerSpan = span(from, from + lower[0].length);
    if (!overlaps(lowerSpan, context.protectedSpans)) return lowerSpan;
  }
  return undefined;
}

const nameDetector: Detector = {
  kind: 'name',
  find(text, context) {
    const found: Span[] = [];
    for (const trigger of text.matchAll(NAME_TRIGGER)) {
      const name = nameAfterTrigger(text, trigger.index + trigger[0].length, context);
      if (name) found.push(name);
    }
    // Un nombre de pila conocido con mayúscula, solo o con apellido, aunque no haya disparador.
    const words = [...text.matchAll(CAPITALIZED_WORDS)];
    for (const [position, word] of words.entries()) {
      if (!isFirstName(word[0]) || isAmbiguousName(word[0])) continue;
      const wordEnd = word.index + word[0].length;
      const next = words[position + 1];
      // Apellido: la palabra siguiente con mayúscula, separada solo por espacios.
      const surname =
        next !== undefined &&
        /^\s+$/u.test(text.slice(wordEnd, next.index)) &&
        !isNotAName(next[0]) &&
        !isFirstName(next[0])
          ? next
          : undefined;
      const candidate = span(word.index, surname ? surname.index + surname[0].length : wordEnd);
      if (!overlaps(candidate, context.protectedSpans)) found.push(candidate);
    }
    return found;
  },
};

/** Orden: lo más específico primero, para que un tramo lo tome el detector que mejor lo entiende. */
export const DETECTORS: readonly Detector[] = [
  emailDetector,
  linkDetector,
  userDetector,
  cardDetector,
  documentDetector,
  phoneDetector,
  addressDetector,
  nameDetector,
];

/** Tramos del texto que coinciden con alguna de las excepciones (sin tildes ni mayúsculas). */
export function protectedSpansFor(text: string, exceptions: readonly string[]): Span[] {
  const haystack = fold(text);
  const found: Span[] = [];
  for (const exception of exceptions) {
    const needle = fold(exception.trim());
    if (needle.length < 3) continue;
    let from = haystack.indexOf(needle);
    while (from !== -1) {
      const end = from + needle.length;
      const before = haystack[from - 1];
      const after = haystack[end];
      const boundary = (character: string | undefined) =>
        !character || !/[\p{L}\p{N}]/u.test(character);
      if (boundary(before) && boundary(after)) found.push(span(from, end));
      from = haystack.indexOf(needle, from + 1);
    }
  }
  return found;
}
