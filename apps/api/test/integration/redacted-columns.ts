import { REDACTION_VERSION, redact } from '@cartio/shared';

// Las filas que los tests insertan directo en la base tienen que llevar también el texto
// anonimizado (RN-42, #322): sin él, la API y el asistente las tratan como no procesadas y no
// las muestran. Es la misma función que usa el guardado real.
export function redactedReview(review: { title?: string | null | undefined; body: string }) {
  return {
    titleRedacted: review.title == null ? null : redact(review.title).text,
    bodyRedacted: redact(review.body).text,
    redactionVersion: REDACTION_VERSION,
  };
}

export function redactedReply(reply: { body: string }) {
  return { bodyRedacted: redact(reply.body).text, redactionVersion: REDACTION_VERSION };
}
