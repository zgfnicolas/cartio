import { relations } from 'drizzle-orm';
import { menuCategories, menuItems } from './menu.ts';
import { merchantMembers, merchants, merchantTypes, openingHours } from './merchants.ts';
import { rewards, stampPrograms } from './loyalty.ts';
import { reviewMenuItems, reviewPhotos, reviewReplies, reviews } from './reviews.ts';

// Relaciones de la API de la 0.45, para el `with` de las relational queries. No crean FKs.
// Solo las que no son ambiguas: las tablas con varias FKs a users (visits, qr_tokens,
// redemptions) se consultan con joins explícitos en sus repositorios.

export const merchantTypesRelations = relations(merchantTypes, ({ many }) => ({
  merchants: many(merchants),
}));

export const merchantsRelations = relations(merchants, ({ one, many }) => ({
  type: one(merchantTypes, { fields: [merchants.typeSlug], references: [merchantTypes.slug] }),
  openingHours: many(openingHours),
  members: many(merchantMembers),
  menuCategories: many(menuCategories),
  menuItems: many(menuItems),
  stampProgram: one(stampPrograms),
  rewards: many(rewards),
}));

export const openingHoursRelations = relations(openingHours, ({ one }) => ({
  merchant: one(merchants, { fields: [openingHours.merchantId], references: [merchants.id] }),
}));

export const merchantMembersRelations = relations(merchantMembers, ({ one }) => ({
  merchant: one(merchants, { fields: [merchantMembers.merchantId], references: [merchants.id] }),
}));

export const stampProgramsRelations = relations(stampPrograms, ({ one }) => ({
  merchant: one(merchants, { fields: [stampPrograms.merchantId], references: [merchants.id] }),
}));

export const rewardsRelations = relations(rewards, ({ one }) => ({
  merchant: one(merchants, { fields: [rewards.merchantId], references: [merchants.id] }),
}));

export const menuCategoriesRelations = relations(menuCategories, ({ one, many }) => ({
  merchant: one(merchants, { fields: [menuCategories.merchantId], references: [merchants.id] }),
  menuItems: many(menuItems),
}));

export const menuItemsRelations = relations(menuItems, ({ one }) => ({
  merchant: one(merchants, { fields: [menuItems.merchantId], references: [merchants.id] }),
  category: one(menuCategories, {
    fields: [menuItems.categoryId],
    references: [menuCategories.id],
  }),
}));

export const reviewsRelations = relations(reviews, ({ one, many }) => ({
  menuItems: many(reviewMenuItems),
  photos: many(reviewPhotos),
  reply: one(reviewReplies),
}));

export const reviewMenuItemsRelations = relations(reviewMenuItems, ({ one }) => ({
  review: one(reviews, { fields: [reviewMenuItems.reviewId], references: [reviews.id] }),
}));

export const reviewPhotosRelations = relations(reviewPhotos, ({ one }) => ({
  review: one(reviews, { fields: [reviewPhotos.reviewId], references: [reviews.id] }),
}));

export const reviewRepliesRelations = relations(reviewReplies, ({ one }) => ({
  review: one(reviews, { fields: [reviewReplies.reviewId], references: [reviews.id] }),
}));
