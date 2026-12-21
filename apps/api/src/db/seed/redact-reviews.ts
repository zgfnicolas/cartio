import { REDACTION_VERSION, redact } from '@cartio/shared';
import type {
  MenuItemRow,
  MerchantRow,
  ReviewMenuItemRow,
  ReviewReplyRow,
  ReviewRow,
} from './seed-types.ts';

type Input = {
  merchants: readonly Pick<MerchantRow, 'id' | 'name'>[];
  menuItems: readonly Pick<MenuItemRow, 'merchantId' | 'name'>[];
  reviews: ReviewRow[];
  reviewMenuItems: ReviewMenuItemRow[];
  reviewReplies: ReviewReplyRow[];
};

/**
 * La base de demo nace anonimizada con la misma función que usa la API (RN-42, #322): el texto
 * que ven el público, el dueño y el asistente es el anonimizado, y el original queda para el autor.
 */
export function redactSeedReviews(input: Input): void {
  const exceptionsByMerchant = new Map<string, string[]>();
  for (const merchant of input.merchants) {
    if (merchant.id) exceptionsByMerchant.set(merchant.id, [merchant.name]);
  }
  for (const item of input.menuItems) {
    exceptionsByMerchant.get(item.merchantId)?.push(item.name);
  }
  const merchantOfReview = new Map<string, string>();
  const clean = (text: string | null | undefined, merchantId: string) =>
    text == null
      ? null
      : redact(text, { exceptions: exceptionsByMerchant.get(merchantId) ?? [] }).text;

  for (const review of input.reviews) {
    if (!review.id) continue;
    merchantOfReview.set(review.id, review.merchantId);
    review.titleRedacted = clean(review.title, review.merchantId);
    review.bodyRedacted = clean(review.body, review.merchantId);
    review.redactionVersion = REDACTION_VERSION;
  }
  for (const item of input.reviewMenuItems) {
    item.customNameRedacted = clean(item.customName, item.merchantId);
    item.commentRedacted = clean(item.comment, item.merchantId);
  }
  for (const reply of input.reviewReplies) {
    reply.bodyRedacted = clean(reply.body, merchantOfReview.get(reply.reviewId) ?? '');
    reply.redactionVersion = REDACTION_VERSION;
  }
}
