import { pgEnum } from "drizzle-orm/pg-core";

// Valores en inglés (ADR 0009). Un pgEnum es difícil de cambiar después: agregar valores
// se puede, quitarlos o renombrarlos exige migrar los datos.

// Rol global de la cuenta. Dueño y empleado son roles por comercio (merchant_members).
export const userRole = pgEnum("user_role", ["customer", "admin"]);
export const merchantRole = pgEnum("merchant_role", ["owner", "staff"]);

export const verificationTokenType = pgEnum("verification_token_type", [
  "email_verification",
  "password_reset",
]);

// customer: QR del cliente (método A); merchant: QR del local (método B).
export const qrTokenType = pgEnum("qr_token_type", ["customer", "merchant"]);
export const visitMethod = pgEnum("visit_method", ["customer_shows", "customer_scans"]);

// menu_item: producto gratis; add_on: extra que se suma a un pedido; discount: porcentaje.
export const rewardType = pgEnum("reward_type", ["menu_item", "add_on", "discount"]);
export const redemptionStatus = pgEnum("redemption_status", ["pending", "delivered", "expired"]);

export const reviewStatus = pgEnum("review_status", ["published", "hidden"]);
export const mealTime = pgEnum("meal_time", [
  "breakfast",
  "lunch",
  "afternoon_snack",
  "dinner",
  "late_night",
]);
export const serviceMode = pgEnum("service_mode", ["dine_in", "takeaway", "delivery"]);
export const occasion = pgEnum("occasion", ["solo", "couple", "family", "friends", "work"]);
export const waitTime = pgEnum("wait_time", [
  "under_10",
  "from_10_to_20",
  "from_20_to_40",
  "over_40",
]);
export const reviewFlagStatus = pgEnum("review_flag_status", ["open", "accepted", "rejected"]);
