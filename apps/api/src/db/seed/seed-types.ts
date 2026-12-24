// Tipos internos del generador del seed de demo (#104): las filas que se insertan y las
// estructuras con las que el generador relaciona personas, comercios, visitas y sellos.
import type * as schema from '../schema/index.ts';
import type { MerchantSeed } from './catalog/merchants.ts';
import type { PersonSeed } from './catalog/people.ts';

export type UserRow = typeof schema.users.$inferInsert;
export type MerchantTypeRow = typeof schema.merchantTypes.$inferInsert;
export type MerchantRow = typeof schema.merchants.$inferInsert;
export type StampProgramRow = typeof schema.stampPrograms.$inferInsert;
export type OpeningHoursRow = typeof schema.openingHours.$inferInsert;
export type MerchantMemberRow = typeof schema.merchantMembers.$inferInsert;
export type MenuCategoryRow = typeof schema.menuCategories.$inferInsert;
export type MenuItemRow = typeof schema.menuItems.$inferInsert;
export type RewardRow = typeof schema.rewards.$inferInsert;
export type QrTokenRow = typeof schema.qrTokens.$inferInsert;
export type VisitRow = typeof schema.visits.$inferInsert;
export type RedemptionRow = typeof schema.redemptions.$inferInsert;
export type StampRow = typeof schema.stamps.$inferInsert;
export type ReviewRow = typeof schema.reviews.$inferInsert;
export type ReviewMenuItemRow = typeof schema.reviewMenuItems.$inferInsert;
export type ReviewPhotoRow = typeof schema.reviewPhotos.$inferInsert;
export type ReviewReplyRow = typeof schema.reviewReplies.$inferInsert;
export type ReviewFlagRow = typeof schema.reviewFlags.$inferInsert;
export type FavoriteRow = typeof schema.favorites.$inferInsert;
export type PlaceRow = typeof schema.places.$inferInsert;
export type SearchSynonymRow = typeof schema.searchSynonyms.$inferInsert;
export type AssistantQueryRow = typeof schema.assistantQueries.$inferInsert;

/** Una imagen a subir al bucket: la ruta que guarda la base y el archivo de `assets/`. */
export interface SeedImage {
  path: string;
  /** Relativo a `apps/api/src/db/seed/assets/`, por ejemplo `covers/cafe-barra.webp`. */
  asset: string;
}

export interface PersonRt {
  seed: PersonSeed;
  id: string;
  /** Comercios de los que es dueño o empleado (RN-08: ahí no puede ser cliente). */
  memberOf: Set<string>;
}

export interface ItemRt {
  key: string;
  id: string;
  name: string;
  photo: string | undefined;
  signature: boolean;
  archived: boolean;
  available: boolean;
}

export interface RewardRt {
  id: string;
  /** Clave del plato del que es recompensa. */
  key: string;
  stampCost: number;
  active: boolean;
}

export interface MerchantRt {
  seed: MerchantSeed;
  id: string;
  ownerId: string;
  /** Dueño y empleados: los que pueden validar visitas y entregar canjes. */
  memberIds: string[];
  createdAt: Date;
  items: ItemRt[];
  rewards: RewardRt[];
}

export interface VisitRt {
  id: string;
  person: PersonRt;
  merchant: MerchantRt;
  createdAt: Date;
  businessDate: string;
  method: 'customer_shows' | 'customer_scans';
  staffId: string;
  jti: string;
  /** Hora local de Argentina, para deducir el momento de la comida de la reseña. */
  localHour: number;
  voided: { at: Date; by: string; reason: string } | null;
}

export interface StampRt {
  id: string;
  visit: VisitRt;
  createdAt: Date;
  expiresAt: Date;
  redemptionId: string | null;
}

export interface ReviewRt {
  id: string;
  visit: VisitRt;
  overall: number;
  createdAt: Date;
  status: 'published' | 'hidden';
  deleted: boolean;
}
