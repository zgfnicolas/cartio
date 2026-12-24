import {
  NEARBY_DEFAULT_RADIUS_METERS,
  merchantTypeSchema,
  roundLocationTo100m,
  toScoreSummary,
  type MerchantLocation,
} from '@cartio/shared';
import type { z } from 'zod';
import { normalizeSearchText } from '../../lib/search-text.ts';
import { isOpenNow, nextOpening, wallClockAt } from './merchants-hours.rules.ts';
import {
  rankMerchantsByTextWithRelevance,
  resolveOpenAtWeekMinute,
  type AssistantMoment,
} from './merchants-assistant.rules.ts';
import type { MerchantAssistantRepository } from './merchants-assistant.repository.ts';

/** Filtros del comercio que también usa la búsqueda de platos (#276, #332). */
export type MerchantAssistantFilterInput = {
  type?: z.infer<typeof merchantTypeSchema> | undefined;
  types?: readonly z.infer<typeof merchantTypeSchema>[] | undefined;
  excludeTypes?: readonly z.infer<typeof merchantTypeSchema>[] | undefined;
  excludeMerchantIds?: readonly string[] | undefined;
  eligibleMerchantIds?: readonly string[] | undefined;
  isNew?: boolean | undefined;
  openNow: boolean;
  at?: AssistantMoment | undefined;
  minScore?: number | undefined;
  priceRanges?: readonly number[] | undefined;
  services?: readonly string[] | undefined;
  paymentMethods?: readonly string[] | undefined;
  near: boolean;
  maxDistanceMeters?: number | undefined;
};

export type MerchantAssistantSearchInput = MerchantAssistantFilterInput & {
  query?: string | undefined;
  lexicalQuery?: string | undefined;
  limit: number;
};

// Tope de comercios elegibles para cruzar con platos. Si un filtro deja más, el corte es por id:
// con el catálogo actual sobra; si crece, hay que paginar o pasar el filtro a la consulta de platos.
const ELIGIBLE_MERCHANTS_LIMIT = 200;

// La próxima apertura solo se informa si el comercio está cerrado y abre hoy o mañana (#333, RN-40).
function closedOpensAt(
  hours: Parameters<typeof isOpenNow>[0],
  clock: Parameters<typeof isOpenNow>[1],
): { opensAt?: NonNullable<ReturnType<typeof nextOpening>> } {
  if (isOpenNow(hours, clock)) return {};
  const opensAt = nextOpening(hours, clock);
  return opensAt ? { opensAt } : {};
}

type Dependencies = {
  repository: Pick<
    MerchantAssistantRepository,
    'searchActive' | 'findPublicSummaryById' | 'findEligibleIds' | 'findPublicSummariesByIds'
  >;
  now?: () => Date;
  timeZone?: string;
};

export function createMerchantAssistantService({
  repository,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
}: Dependencies) {
  // Los filtros del comercio, ya en la forma del repositorio. RN-40/RN-41 para el horario y RNF-09 para ubicación.
  function catalogFilters(input: MerchantAssistantFilterInput, location?: MerchantLocation) {
    const roundedLocation = location ? roundLocationTo100m(location) : undefined;
    const openAtWeekMinute = resolveOpenAtWeekMinute({
      moment: input.at,
      openNow: input.openNow,
      now: now(),
      timeZone,
    });
    return {
      ...(input.type !== undefined && { type: input.type }),
      ...(input.types?.length && { types: input.types }),
      ...(input.excludeTypes?.length && { excludeTypes: input.excludeTypes }),
      ...(input.excludeMerchantIds?.length && { excludeMerchantIds: input.excludeMerchantIds }),
      ...(input.eligibleMerchantIds !== undefined && {
        eligibleMerchantIds: input.eligibleMerchantIds,
      }),
      ...(input.isNew !== undefined && { isNew: input.isNew }),
      ...(openAtWeekMinute !== undefined && { openAtWeekMinute }),
      ...(input.minScore !== undefined && { minScore: input.minScore }),
      ...(input.priceRanges?.length && { priceRanges: input.priceRanges }),
      ...(input.services?.length && { services: input.services }),
      ...(input.paymentMethods?.length && { paymentMethods: input.paymentMethods }),
      ...(roundedLocation && { location: roundedLocation }),
      radiusMeters: input.maxDistanceMeters ?? NEARBY_DEFAULT_RADIUS_METERS,
    };
  }

  return {
    // `undefined` = la pregunta no pide ningún filtro del comercio (no hay que restringir platos).
    async findEligibleMerchantIds(
      input: MerchantAssistantFilterInput,
      location?: MerchantLocation,
    ): Promise<string[] | undefined> {
      const filters = catalogFilters(input, input.near ? location : undefined);
      const restricts = Object.keys(filters).some((key) => key !== 'radiusMeters');
      if (!restricts) return undefined;
      return repository.findEligibleIds(filters, ELIGIBLE_MERCHANTS_LIMIT);
    },

    // Datos estructurados del comercio de cada plato, para cruzar sin pedir cada ficha.
    async getSummaries(merchantIds: readonly string[]) {
      const clock = wallClockAt(now(), timeZone);
      const rows = await repository.findPublicSummariesByIds(merchantIds);
      return new Map(
        rows.map((row) => [
          row.merchantId,
          {
            name: row.name,
            typeSlug: merchantTypeSchema.parse(row.typeSlug),
            priceRange: row.priceRange,
            openNow: isOpenNow(row.openingHours, clock),
            ...closedOpensAt(row.openingHours, clock),
            ...toScoreSummary(row.scoreSum, row.reviewCount),
          },
        ]),
      );
    },

    async search(input: MerchantAssistantSearchInput, location?: MerchantLocation) {
      const clock = wallClockAt(now(), timeZone);
      const filters = catalogFilters(input, location);
      const text = input.query === undefined ? '' : normalizeSearchText(input.query);
      const lexicalText =
        input.lexicalQuery === undefined ? undefined : normalizeSearchText(input.lexicalQuery);
      const { primary, fuzzy } = await repository.searchActive({
        ...(text !== '' && { text }),
        ...(lexicalText !== undefined && lexicalText !== '' && { lexicalText }),
        ...filters,
        near: input.near,
        limit: input.limit,
        candidateLimit:
          input.near || text !== '' || (lexicalText ?? '') !== ''
            ? Math.min(Math.max(input.limit * 4, 20), 40)
            : input.limit,
      });
      // Con texto manda la relevancia (RN-15 desempata); sin texto, el puntaje ajustado.
      const hasText = text !== '' || (lexicalText ?? '') !== '';
      const rankedWithScore = hasText
        ? rankMerchantsByTextWithRelevance({ primary, fuzzy })
        : (input.near
            ? primary.toSorted(
                (first, second) =>
                  second.adjustedScore - first.adjustedScore ||
                  (first.distanceMeters ?? Number.POSITIVE_INFINITY) -
                    (second.distanceMeters ?? Number.POSITIVE_INFINITY) ||
                  first.merchantId.localeCompare(second.merchantId),
              )
            : primary
          ).map((item) => ({ item, relevanceScore: undefined }));

      return {
        results: rankedWithScore.slice(0, input.limit).map(({ item: row, relevanceScore }) => ({
          merchantId: row.merchantId,
          slug: row.slug,
          name: row.name,
          typeSlug: merchantTypeSchema.parse(row.typeSlug),
          ...toScoreSummary(row.scoreSum, row.reviewCount),
          adjustedScore: row.adjustedScore,
          openNow: isOpenNow(row.openingHours, clock),
          ...closedOpensAt(row.openingHours, clock),
          ...(relevanceScore !== undefined && { relevanceScore }),
          ...(row.distanceMeters !== undefined && {
            distanceMeters: row.distanceMeters,
          }),
        })),
      };
    },

    async getPublicSummary(merchantId: string) {
      const row = await repository.findPublicSummaryById(merchantId);
      if (!row) return null;

      const clock = wallClockAt(now(), timeZone);
      const { scoreSum, openingHours, typeSlug, ...profile } = row;
      return {
        ...profile,
        typeSlug: merchantTypeSchema.parse(typeSlug),
        ...toScoreSummary(scoreSum, row.reviewCount),
        openNow: isOpenNow(openingHours, clock),
        openingHours: openingHours.map(({ dayOfWeek, opensAt, closesAt }) => ({
          dayOfWeek,
          opensAt: opensAt.slice(0, 5),
          closesAt: closesAt.slice(0, 5),
        })),
      };
    },

    async getPublicSummariesByIds(merchantIds: readonly string[]) {
      if (merchantIds.length === 0) return [];
      const rows = await repository.findPublicSummariesByIds(merchantIds);
      const clock = wallClockAt(now(), timeZone);
      const byId = new Map(
        rows.map((row) => {
          const { scoreSum, openingHours, typeSlug, ...profile } = row;
          return [
            row.merchantId,
            {
              ...profile,
              typeSlug: merchantTypeSchema.parse(typeSlug),
              ...toScoreSummary(scoreSum, row.reviewCount),
              openNow: isOpenNow(openingHours, clock),
              openingHours: openingHours.map(({ dayOfWeek, opensAt, closesAt }) => ({
                dayOfWeek,
                opensAt: opensAt.slice(0, 5),
                closesAt: closesAt.slice(0, 5),
              })),
            },
          ] as const;
        }),
      );
      return merchantIds.flatMap((id) => {
        const entry = byId.get(id);
        return entry ? [entry] : [];
      });
    },
  };
}

export type MerchantAssistantService = ReturnType<typeof createMerchantAssistantService>;
