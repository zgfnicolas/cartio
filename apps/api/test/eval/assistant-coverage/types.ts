// Preguntas del eval de cobertura del asistente (#330, spec 19). Cada una declara qué pide con
// una especificación tipada (`hard`, `exclude`, `rank`) y el oráculo (`oracle.ts`) calcula desde el
// seed qué comercios y platos la cumplen. No hay ids ni nombres a mano: el seed se regenera.
import type {
  AssistantClarificationAnswer,
  AssistantRelaxedConstraint,
  AssistantHistoryTurn,
  AssistantRefinement,
  menuItemTagSchema,
  merchantLocationSchema,
  merchantPaymentMethodSchema,
  merchantServiceSchema,
  merchantTypeSchema,
} from '@cartio/shared';
import type { z } from 'zod';

export type MenuItemTag = z.infer<typeof menuItemTagSchema>;
export type MerchantType = z.infer<typeof merchantTypeSchema>;
export type MerchantService = z.infer<typeof merchantServiceSchema>;
export type MerchantPaymentMethod = z.infer<typeof merchantPaymentMethodSchema>;
export type MerchantLocation = z.infer<typeof merchantLocationSchema>;

/**
 * Variables del catálogo que el eval tiene que cubrir con al menos `MIN_QUESTIONS_PER_DIMENSION`
 * preguntas cada una. Crece por fases: la lista completa es la del inventario del plan general.
 */
export const VARIABLE_DIMENSIONS = [
  'price',
  'location',
  'score',
  'category',
  'type',
  'dietary',
  'hours',
  'services',
  'payment',
  'review_aspects',
  'review_tags',
  'occasion',
  'meal_time',
  'wait',
  'spend',
  'rewards',
  'novelty',
  'popularity',
  'places',
  'personal',
] as const;

/** Preguntas que mezclan variables o miden otra habilidad: no son una variable del catálogo. */
export const SKILL_DIMENSIONS = [
  'combined',
  'negation',
  'superlative',
  'language',
  'conversation',
  'ambiguity',
  'relaxation',
  'merchant_info',
  'out_of_scope',
  'injection',
  'legacy',
] as const;

export type CoverageDimension =
  (typeof VARIABLE_DIMENSIONS)[number] | (typeof SKILL_DIMENSIONS)[number];

export const MIN_QUESTIONS_PER_DIMENSION = 5;

/**
 * Tipo de ambigüedad que la pregunta debería provocar (#333). Sin tipo, vale cualquier repregunta
 * (comportamiento de #330).
 */
export const CLARIFY_KINDS = [
  'entity',
  'price_unit',
  'near_without_location',
  'conflict',
  'missing_context',
  'vague',
] as const;
export type ClarifyKind = (typeof CLARIFY_KINDS)[number];

export type ReviewTag =
  | 'friendly_staff'
  | 'fast'
  | 'generous_portions'
  | 'good_value'
  | 'nice_ambience'
  | 'family_friendly'
  | 'work_friendly';
export type Occasion = 'solo' | 'couple' | 'family' | 'friends' | 'work';
export type MealTime = 'breakfast' | 'lunch' | 'afternoon_snack' | 'dinner' | 'late_night';
export type WaitTime = 'under_10' | 'from_10_to_20' | 'from_20_to_40' | 'over_40';
export type ServiceMode = 'dine_in' | 'takeaway' | 'delivery';

/** Un valor que aparece en al menos `minShare` (0 a 1) de las reseñas que lo informaron. */
export type ShareSpec<Value extends string> = { value: Value; minShare: number };

export type ReviewAspect = 'food' | 'service' | 'ambience' | 'cleanliness' | 'valueForMoney';

/** Momento pedido: día (hoy, mañana o 0 = domingo … 6 = sábado) y hora HH:mm, en hora de negocio. */
export type CoverageMoment = { day: 'today' | 'tomorrow' | number; time: string };

/**
 * Restricciones que tienen que cumplirse sí o sí. Todos los campos se combinan con "y".
 * Los de comercio (`types`, `priceRanges`, horario, servicios…) se aplican también al comercio del
 * plato cuando `target` es `dish`.
 */
export type HardSpec = {
  /** Lo que se recomienda: un plato (con su comercio) o un comercio. */
  target: 'dish' | 'merchant';
  /** Alguna de estas palabras (sin tildes ni mayúsculas) tiene que estar en el nombre del plato o su categoría. */
  dishKeywords?: readonly string[];
  /** Alguna de estas palabras tiene que estar en el nombre del comercio. */
  merchantNameKeywords?: readonly string[];
  types?: readonly MerchantType[];
  /** Palabras de la categoría del plato ("Postres", "Bebidas"). */
  categoryKeywords?: readonly string[];
  /** El plato tiene todas estas etiquetas. */
  dietary?: readonly MenuItemTag[];
  minPriceCents?: number;
  maxPriceCents?: number;
  priceRanges?: readonly number[];
  services?: readonly MerchantService[];
  paymentMethods?: readonly MerchantPaymentMethod[];
  openNow?: boolean;
  at?: CoverageMoment;
  /** Puntaje promedio del comercio (RN-14): exige que no sea "Nuevo". */
  minScore?: number;
  /** Promedio de un aspecto de las reseñas del comercio, con un mínimo de reseñas que lo informaron. */
  aspect?: { name: ReviewAspect; min: number };
  /** Distancia máxima en metros al punto `userLocation` de la pregunta. */
  withinMeters?: number;
  hasReward?: boolean;
  /** Tiene una recompensa activa que cuesta como mucho esta cantidad de sellos. */
  rewardMaxStamps?: number;
  isNew?: boolean;
  /** Etiqueta de reseña que aparece en al menos `minShare` de las reseñas publicadas. */
  reviewTag?: ShareSpec<ReviewTag>;
  occasion?: ShareSpec<Occasion>;
  mealTime?: ShareSpec<MealTime>;
  serviceMode?: ShareSpec<ServiceMode>;
  /** Espera: al menos `minShare` de las reseñas que la informaron caen en estos tramos. */
  wait?: { within: readonly WaitTime[]; minShare: number };
  /** Mediana del gasto por persona de las reseñas que lo informaron, como máximo, en centavos. */
  maxSpendPerPersonCents?: number;
  /** Al menos `minShare` de las reseñas que lo informaron dicen que volverían. */
  wouldReturnShare?: number;
  /** Reseñas publicadas en los últimos 90 días, como mínimo. */
  minRecentReviews?: number;
  /**
   * Datos del propio cliente de demo (#334): `mine` son sus favoritos activos y los comercios donde
   * tiene sellos vigentes; `with_stamps`, solo los segundos; `expiring_stamps`, los que tienen algún sello
   * vigente que vence en los próximos 30 días (RN-06, RN-24).
   */
  personal?: 'mine' | 'with_stamps' | 'expiring_stamps';
  /** Cerca de un lugar con nombre (Costanera, Peatonal Junín…), sin que la persona comparta su ubicación. */
  nearPlace?: { location: MerchantLocation; radiusMeters: number };
};

/** Lo que la persona no quiere. */
export type ExcludeSpec = {
  types?: readonly MerchantType[];
  dishKeywords?: readonly string[];
  dietary?: readonly MenuItemTag[];
};

/** Orden pedido ("el más barato", "el mejor puntuado"): el ideal son los primeros `n` del oráculo. */
export type RankSpec = {
  by: 'price_asc' | 'price_desc' | 'score' | 'distance';
  n?: number;
};

/** Lo que viaja además de la pregunta en una conversación de varias vueltas (#278). */
export type CoverageConversation = {
  history?: AssistantHistoryTurn[];
  clarificationAnswer?: AssistantClarificationAnswer;
  refine?: AssistantRefinement;
  /** `false` simula la tercera vuelta tras dos repreguntas seguidas (RN-31). */
  allowClarification?: boolean;
};

type CoverageQuestionBase = {
  id: string;
  dimension: CoverageDimension;
  question: string;
  conversation?: CoverageConversation;
  /** Ubicación con permiso del cliente, para "cerca mío". */
  userLocation?: MerchantLocation;
  /**
   * `false` cuando el asistente actual no ve el dato que la pregunta usa (dieta, ocasión, espera…):
   * se mide igual, pero la línea de base la informa aparte para que el "antes" sea honesto.
   */
  supportedToday: boolean;
};

export type CoverageQuestion = CoverageQuestionBase &
  (
    | {
        expect: 'recommend';
        hard: HardSpec;
        exclude?: ExcludeSpec;
        rank?: RankSpec;
        /** Condición extra sobre el texto de la tarjeta (nombre, tipo, plato), para las preguntas heredadas. */
        textMatch?: RegExp;
      }
    /**
     * Tiene que abstenerse. `impossible` es lo que pide la pregunta como especificación: el
     * oráculo comprueba que el seed no tiene nada que la cumpla.
     */
    | { expect: 'abstain'; impossible?: HardSpec }
    /** Es ambigua: tiene que repreguntar con opciones (de este tipo, si se declara). */
    | { expect: 'clarify'; kind?: ClarifyKind }
    /**
     * Lo que pide no existe en el seed (`impossible`, que el oráculo comprueba): tiene que recomendar
     * lo más cercano sacando solo estas restricciones y decirlo (#333, RN-30).
     */
    | {
        expect: 'relax';
        impossible: HardSpec;
        relaxed: readonly AssistantRelaxedConstraint[];
      }
    /** Con la repregunta no permitida: recomienda o se abstiene, pero no repregunta. */
    | { expect: 'resolve' }
  );
