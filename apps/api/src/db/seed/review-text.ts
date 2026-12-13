// Arma el texto de una reseña del seed (#104) combinando los fragmentos de `catalog/reviews.ts`.
// El cuerpo cumple el CHECK de la base (80 a 2000 caracteres) y habla de los platos reseñados,
// que es lo que después lee el asistente (RN-30).
import type { MerchantTypeSlug } from './catalog/merchants.ts';
import {
  closings,
  extraLines,
  itemLines,
  openings,
  serviceLines,
  signatureLines,
  titles,
  type Score,
} from './catalog/reviews.ts';
import type { Rng } from './random.ts';

export interface ReviewedItem {
  key: string;
  name: string;
  score: Score;
}

export const MIN_BODY_LENGTH = 80;

export const toScore = (value: number): Score =>
  Math.min(5, Math.max(1, Math.round(value))) as Score;

// "Roll Philadelphia (8)" → "roll philadelphia": sin la cantidad entre paréntesis.
const spoken = (name: string): string =>
  name
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .trim()
    .toLowerCase();

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const fill = (template: string, item: string): string =>
  template.replaceAll('{item}', item).replaceAll('{Item}', capitalize(item));

function itemSentence(rng: Rng, item: ReviewedItem): string {
  const special = signatureLines[item.key]?.[item.score];
  if (special && rng.chance(0.85)) return rng.pick(special);
  return fill(rng.pick(itemLines[item.score]), spoken(item.name));
}

export function composeReviewText(
  rng: Rng,
  input: { type: MerchantTypeSlug; overall: Score; items: readonly ReviewedItem[] },
): { title: string | null; body: string } {
  const { type, overall, items } = input;
  const parts: string[] = [rng.pick(openings[type][overall])];

  for (const item of items.slice(0, 2)) parts.push(itemSentence(rng, item));
  if (rng.chance(0.75)) parts.push(rng.pick(serviceLines[overall]));
  if (rng.chance(0.45)) parts.push(rng.pick(extraLines[overall]));
  parts.push(rng.pick(closings[overall]));

  let body = parts.join(' ');
  // Un cuerpo corto rompería el CHECK: se completa con una frase más.
  for (let attempt = 0; body.length < MIN_BODY_LENGTH && attempt < 4; attempt += 1) {
    body = `${body} ${rng.pick(serviceLines[overall])}`;
  }

  const title = rng.chance(0.65) ? rng.pick(titles[overall]) : null;
  return { title, body };
}
