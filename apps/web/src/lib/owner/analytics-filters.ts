import {
  ANALYTICS_MAX_RANGE_DAYS,
  mealTimeSchema,
  merchantAnalyticsCompareSchema,
  merchantAnalyticsCustomerSegmentSchema,
  merchantAnalyticsGranularitySchema,
  merchantAnalyticsPresetSchema,
  occasionSchema,
  serviceModeSchema,
  visitMethodSchema,
  waitTimeSchema,
  type MealTime,
  type MerchantAnalyticsCompare,
  type MerchantAnalyticsCustomerSegment,
  type MerchantAnalyticsGranularity,
  type MerchantAnalyticsPreset,
  type MerchantOkrMetricKey,
  type MerchantRfmSegment,
  type Occasion,
  type ReviewTag,
  type ServiceMode,
  type VisitMethod,
  type WaitTime,
} from '@cartio/shared';

export const ANALYTICS_TABS = [
  'overview',
  'operations',
  'customers',
  'loyalty',
  'diagnosis',
  'visits',
] as const;

export type AnalyticsTab = (typeof ANALYTICS_TABS)[number];

export type AnalyticsFilterState = {
  preset: MerchantAnalyticsPreset;
  from?: string | undefined;
  to?: string | undefined;
  compare: MerchantAnalyticsCompare;
  granularity: MerchantAnalyticsGranularity;
  method?: VisitMethod | undefined;
  dayOfWeek?: number | undefined;
  staffId?: string | undefined;
  customerSegment: MerchantAnalyticsCustomerSegment;
  mealTime?: MealTime | undefined;
  serviceMode?: ServiceMode | undefined;
  occasion?: Occasion | undefined;
  waitTime?: WaitTime | undefined;
  categoryId?: string | undefined;
};

export const DEFAULT_ANALYTICS_FILTERS: AnalyticsFilterState = {
  preset: '30d',
  compare: 'previous_period',
  granularity: 'auto',
  customerSegment: 'all',
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseEnumParam<T extends string>(
  raw: string | null,
  validValues: readonly T[],
): T | undefined {
  if (!raw) return undefined;
  return (validValues as readonly string[]).includes(raw) ? (raw as T) : undefined;
}

const argentinaDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// RN-40: fecha actual según el día de negocio en Argentina (YYYY-MM-DD).
export function todayInArgentina(now = new Date()): string {
  return argentinaDateFormatter.format(now);
}

function isRealIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isValidCustomRange(from?: string, to?: string): boolean {
  if (!from || !to || !isRealIsoDate(from) || !isRealIsoDate(to)) return false;
  if (from > to) return false;
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
  return days >= 1 && days <= ANALYTICS_MAX_RANGE_DAYS;
}

export function parseAnalyticsFilters(searchParams: { get(name: string): string | null }): {
  tab: AnalyticsTab;
  filters: AnalyticsFilterState;
} {
  const tab = parseEnumParam(searchParams.get('tab'), ANALYTICS_TABS) ?? 'overview';
  const preset =
    parseEnumParam(searchParams.get('preset'), merchantAnalyticsPresetSchema.options) ?? '30d';
  const rawFrom = searchParams.get('from') ?? undefined;
  const rawTo = searchParams.get('to') ?? undefined;
  const hasValidRange = isValidCustomRange(rawFrom, rawTo);
  const effectivePreset: MerchantAnalyticsPreset =
    preset === 'custom' && !hasValidRange ? '30d' : preset;

  const rawDay = searchParams.get('dayOfWeek');
  const parsedDay = rawDay !== null && /^[0-6]$/.test(rawDay) ? Number(rawDay) : undefined;

  const rawStaff = searchParams.get('staffId');
  const rawCategory = searchParams.get('categoryId');

  return {
    tab,
    filters: {
      preset: effectivePreset,
      ...(effectivePreset === 'custom' && hasValidRange ? { from: rawFrom, to: rawTo } : {}),
      compare:
        parseEnumParam(searchParams.get('compare'), merchantAnalyticsCompareSchema.options) ??
        'previous_period',
      granularity:
        parseEnumParam(
          searchParams.get('granularity'),
          merchantAnalyticsGranularitySchema.options,
        ) ?? 'auto',
      method: parseEnumParam(searchParams.get('method'), visitMethodSchema.options),
      dayOfWeek: parsedDay,
      staffId: rawStaff && UUID_RE.test(rawStaff) ? rawStaff : undefined,
      customerSegment:
        parseEnumParam(
          searchParams.get('customerSegment'),
          merchantAnalyticsCustomerSegmentSchema.options,
        ) ?? 'all',
      mealTime: parseEnumParam(searchParams.get('mealTime'), mealTimeSchema.options),
      serviceMode: parseEnumParam(searchParams.get('serviceMode'), serviceModeSchema.options),
      occasion: parseEnumParam(searchParams.get('occasion'), occasionSchema.options),
      waitTime: parseEnumParam(searchParams.get('waitTime'), waitTimeSchema.options),
      categoryId: rawCategory && UUID_RE.test(rawCategory) ? rawCategory : undefined,
    },
  };
}

function appendFilterParams(params: URLSearchParams, filters: AnalyticsFilterState) {
  if (filters.preset !== '30d') params.set('preset', filters.preset);
  if (filters.preset === 'custom' && filters.from && filters.to) {
    params.set('from', filters.from);
    params.set('to', filters.to);
  }
  if (filters.compare !== 'previous_period') params.set('compare', filters.compare);
  if (filters.granularity !== 'auto') params.set('granularity', filters.granularity);
  if (filters.method) params.set('method', filters.method);
  if (filters.dayOfWeek !== undefined) params.set('dayOfWeek', String(filters.dayOfWeek));
  if (filters.staffId) params.set('staffId', filters.staffId);
  if (filters.customerSegment !== 'all') params.set('customerSegment', filters.customerSegment);
  if (filters.mealTime) params.set('mealTime', filters.mealTime);
  if (filters.serviceMode) params.set('serviceMode', filters.serviceMode);
  if (filters.occasion) params.set('occasion', filters.occasion);
  if (filters.waitTime) params.set('waitTime', filters.waitTime);
  if (filters.categoryId) params.set('categoryId', filters.categoryId);
}

export function serializeAnalyticsFilters(state: {
  tab: AnalyticsTab;
  filters: AnalyticsFilterState;
}): URLSearchParams {
  const params = new URLSearchParams();
  if (state.tab !== 'overview') params.set('tab', state.tab);
  appendFilterParams(params, state.filters);
  return params;
}

export function toApiQueryString(filters: AnalyticsFilterState): string {
  const params = new URLSearchParams();
  appendFilterParams(params, filters);
  return params.toString();
}

export function countActiveAdvancedFilters(filters: AnalyticsFilterState): number {
  let count = 0;
  if (filters.method) count += 1;
  if (filters.dayOfWeek !== undefined) count += 1;
  if (filters.staffId) count += 1;
  if (filters.customerSegment !== 'all') count += 1;
  if (filters.mealTime) count += 1;
  if (filters.serviceMode) count += 1;
  if (filters.occasion) count += 1;
  if (filters.waitTime) count += 1;
  if (filters.categoryId) count += 1;
  return count;
}

export function clearAdvancedFilters(filters: AnalyticsFilterState): AnalyticsFilterState {
  return {
    preset: filters.preset,
    ...(filters.from && filters.to ? { from: filters.from, to: filters.to } : {}),
    compare: filters.compare,
    granularity: filters.granularity,
    customerSegment: 'all',
  };
}

export const ANALYTICS_TAB_LABELS: Record<AnalyticsTab, string> = {
  overview: 'Resumen y OKRs',
  operations: 'Horarios y caja',
  customers: 'Clientes',
  loyalty: 'Fidelización',
  diagnosis: 'Menú y diagnóstico',
  visits: 'Visitas recientes',
};

export const PRESET_LABELS: Record<MerchantAnalyticsPreset, string> = {
  '7d': '7 días',
  '30d': '30 días',
  '90d': '90 días',
  '180d': '6 meses',
  '365d': '1 año',
  this_month: 'Mes actual',
  last_month: 'Mes anterior',
  custom: 'Personalizado',
};

export const DAY_OF_WEEK_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;
export const DAY_OF_WEEK_FULL = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export const VISIT_METHOD_LABELS: Record<VisitMethod, string> = {
  customer_shows: 'QR del cliente',
  customer_scans: 'QR del comercio',
};

export const CUSTOMER_SEGMENT_LABELS: Record<MerchantAnalyticsCustomerSegment, string> = {
  all: 'Todos los clientes',
  new: 'Clientes nuevos',
  returning: 'Clientes recurrentes',
};

export const RFM_SEGMENT_LABELS: Record<MerchantRfmSegment, string> = {
  frequent: 'Frecuentes',
  growing: 'En crecimiento',
  at_risk: 'En riesgo',
  dormant: 'Dormidos',
};

export const MEAL_TIME_LABELS: Record<MealTime, string> = {
  breakfast: 'Desayuno',
  lunch: 'Almuerzo',
  afternoon_snack: 'Merienda',
  dinner: 'Cena',
  late_night: 'Trasnoche',
};

export const SERVICE_MODE_LABELS: Record<ServiceMode, string> = {
  dine_in: 'En el local',
  takeaway: 'Para llevar',
  delivery: 'Delivery',
};

export const OCCASION_LABELS: Record<Occasion, string> = {
  solo: 'Solo',
  couple: 'Pareja',
  family: 'Familia',
  friends: 'Amigos',
  work: 'Trabajo',
};

export const WAIT_TIME_LABELS: Record<WaitTime, string> = {
  under_10: 'Menos de 10 min',
  from_10_to_20: '10 a 20 min',
  from_20_to_40: '20 a 40 min',
  over_40: 'Más de 40 min',
};

export const ASPECT_LABELS = {
  food: 'Comida',
  service: 'Atención',
  ambience: 'Ambiente',
  cleanliness: 'Limpieza',
  value_for_money: 'Precio-calidad',
} as const;

export const REVIEW_TAG_LABELS: Record<ReviewTag, string> = {
  friendly_staff: 'Buena atención',
  fast: 'Rápido',
  generous_portions: 'Porciones abundantes',
  good_value: 'Buen precio',
  nice_ambience: 'Lindo ambiente',
  family_friendly: 'Ideal en familia',
  work_friendly: 'Apto para trabajar',
};

export const OKR_STATUS_LABELS = {
  achieved: 'Cumplido',
  on_track: 'En camino',
  at_risk: 'En riesgo',
  no_data: 'Sin datos',
} as const;

export const OKR_PERIOD_LABELS = {
  monthly: 'Mensual',
  quarterly: 'Trimestral',
} as const;

export const OKR_KEY_UNITS: Record<MerchantOkrMetricKey, string> = {
  visits_total: 'visitas',
  returning_rate_pct: '%',
  average_score: '★',
  review_reply_rate_pct: '%',
  redemption_rate_pct: '%',
  review_conversion_pct: '%',
};

export function describeActiveFilters(filters: AnalyticsFilterState): string[] {
  const labels: string[] = [];
  if (filters.customerSegment !== 'all') {
    labels.push(`Segmento: ${CUSTOMER_SEGMENT_LABELS[filters.customerSegment]}`);
  }
  if (filters.method) {
    labels.push(`Método: ${VISIT_METHOD_LABELS[filters.method]}`);
  }
  if (filters.dayOfWeek !== undefined) {
    labels.push(`Día: ${DAY_OF_WEEK_FULL[filters.dayOfWeek] ?? String(filters.dayOfWeek)}`);
  }
  if (filters.mealTime) {
    labels.push(`Momento: ${MEAL_TIME_LABELS[filters.mealTime]}`);
  }
  if (filters.serviceMode) {
    labels.push(`Modalidad: ${SERVICE_MODE_LABELS[filters.serviceMode]}`);
  }
  if (filters.occasion) {
    labels.push(`Ocasión: ${OCCASION_LABELS[filters.occasion]}`);
  }
  if (filters.waitTime) {
    labels.push(`Espera: ${WAIT_TIME_LABELS[filters.waitTime]}`);
  }
  if (filters.staffId) {
    labels.push('Personal de caja filtrado');
  }
  if (filters.categoryId) {
    labels.push('Categoría del menú filtrada');
  }
  return labels;
}
