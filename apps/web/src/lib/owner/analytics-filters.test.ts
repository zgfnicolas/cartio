import { describe, expect, it } from 'vitest';
import {
  clearAdvancedFilters,
  countActiveAdvancedFilters,
  describeActiveFilters,
  isValidCustomRange,
  parseAnalyticsFilters,
  serializeAnalyticsFilters,
  toApiQueryString,
  todayInArgentina,
} from './analytics-filters';

describe('filtros de analítica del comercio', () => {
  it('usa defaults seguros e ignora valores inválidos o rangos custom mayores a 366 días', () => {
    const defaults = parseAnalyticsFilters(new URLSearchParams());
    expect(defaults.tab).toBe('overview');
    expect(defaults.filters).toEqual({
      preset: '30d',
      compare: 'previous_period',
      granularity: 'auto',
      customerSegment: 'all',
    });

    const invalid = parseAnalyticsFilters(
      new URLSearchParams({
        tab: 'inventada',
        preset: 'custom',
        from: '2025-01-01',
        to: '2026-06-01',
        dayOfWeek: '9',
        staffId: 'no-uuid',
      }),
    );
    expect(invalid.tab).toBe('overview');
    expect(invalid.filters.preset).toBe('30d');
    expect(invalid.filters.dayOfWeek).toBeUndefined();
    expect(invalid.filters.staffId).toBeUndefined();
  });

  it('serializa filtros y pestaña de forma limpia y cuenta filtros avanzados', () => {
    const staffId = '00000000-0000-4000-8000-000000000010';
    const parsed = parseAnalyticsFilters(
      new URLSearchParams({
        tab: 'diagnosis',
        preset: '90d',
        compare: 'none',
        dayOfWeek: '5',
        staffId,
        mealTime: 'dinner',
        customerSegment: 'returning',
      }),
    );

    expect(parsed.tab).toBe('diagnosis');
    expect(countActiveAdvancedFilters(parsed.filters)).toBe(4);
    expect(serializeAnalyticsFilters(parsed).toString()).toContain('tab=diagnosis');
    expect(toApiQueryString(parsed.filters)).toContain('preset=90d');
    expect(toApiQueryString(parsed.filters)).toContain('mealTime=dinner');

    const cleared = clearAdvancedFilters(parsed.filters);
    expect(countActiveAdvancedFilters(cleared)).toBe(0);
    expect(cleared.preset).toBe('90d');
    expect(cleared.compare).toBe('none');
  });

  it('valida rangos custom hasta 366 días y rechaza fechas invertidas o inexistentes', () => {
    expect(isValidCustomRange('2024-01-01', '2024-12-31')).toBe(true); // 366 días (bisiesto)
    expect(isValidCustomRange('2024-01-01', '2025-01-01')).toBe(false); // 367 días
    expect(isValidCustomRange('2026-01-01', '2026-12-31')).toBe(true);
    expect(isValidCustomRange('2026-12-31', '2026-01-01')).toBe(false);
    expect(isValidCustomRange('2025-01-01', '2026-02-01')).toBe(false);
    expect(isValidCustomRange('2026-02-31', '2026-03-01')).toBe(false);
    expect(isValidCustomRange('2026-01-01', undefined)).toBe(false);
  });

  it('rn40 calcula hoy en Argentina, conserva domingo (0) y omite defaults al serializar', () => {
    // 02:30Z del 6/12 todavía es 5/12 23:30 en Argentina.
    expect(todayInArgentina(new Date('2026-12-06T02:30:00Z'))).toBe('2026-12-05');

    const sunday = parseAnalyticsFilters(
      new URLSearchParams({ dayOfWeek: '0', categoryId: 'no-uuid' }),
    );
    expect(sunday.filters.dayOfWeek).toBe(0);
    expect(sunday.filters.categoryId).toBeUndefined();

    const defaults = parseAnalyticsFilters(new URLSearchParams());
    expect(serializeAnalyticsFilters(defaults).toString()).toBe('');
  });

  it('describe los filtros activos en español rioplatense', () => {
    const defaults = parseAnalyticsFilters(new URLSearchParams()).filters;
    expect(describeActiveFilters(defaults)).toEqual([]);

    const filtered = parseAnalyticsFilters(
      new URLSearchParams({
        customerSegment: 'returning',
        method: 'customer_scans',
        dayOfWeek: '6',
        mealTime: 'dinner',
        serviceMode: 'dine_in',
        occasion: 'friends',
        waitTime: 'under_10',
        staffId: '00000000-0000-4000-8000-000000000010',
        categoryId: '00000000-0000-4000-8000-000000000020',
      }),
    ).filters;

    expect(describeActiveFilters(filtered)).toEqual([
      'Segmento: Clientes recurrentes',
      'Método: QR del comercio',
      'Día: Sábado',
      'Momento: Cena',
      'Modalidad: En el local',
      'Ocasión: Amigos',
      'Espera: Menos de 10 min',
      'Personal de caja filtrado',
      'Categoría del menú filtrada',
    ]);
  });
});
