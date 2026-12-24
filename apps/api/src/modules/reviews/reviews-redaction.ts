import { redact } from '@cartio/shared';

/** Texto anonimizado, o null si no hay texto (RN-42, #322). */
export function redactText(text: string | null, exceptions: readonly string[]): string | null {
  return text === null ? null : redact(text, { exceptions }).text;
}
