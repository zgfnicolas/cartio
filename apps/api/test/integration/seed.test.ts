import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../../src/db/client.ts';
import {
  DEMO_MERCHANT_A,
  DEMO_MERCHANT_B,
  DEMO_VENUE,
} from '../../src/db/seed/catalog/merchants.ts';
import { DEMO_CUSTOMER } from '../../src/db/seed/catalog/people.ts';
import { createClock } from '../../src/db/seed/clock.ts';
import { BUSINESS_TZ } from '../../src/db/seed/generate.ts';
import { seedId } from '../../src/db/seed/ids.ts';
import { runSeed, type SeedResult } from '../../src/db/seed/run-seed.ts';
import { verifySeed } from '../../src/db/seed/verify.ts';
import { isImagePath } from '../../src/lib/storage/storage.ts';

// Reloj controlado: el seed recibe la hora, no la lee.
const NOW = new Date('2026-12-13T15:00:00-03:00');
const TODAY = createClock(NOW, BUSINESS_TZ).today;
const passwordHashes = { demo: 'hash-demo', admin: 'hash-admin' };

const db = createDb(inject('databaseUrl'));
let loaded: SeedResult;

beforeAll(async () => {
  // runSeed verifica las reglas dentro de la transacción: si alguna falla, lanza.
  loaded = await runSeed(db, { now: NOW, passwordHashes });
});
afterAll(async () => {
  await db.$client.end();
});

const count = async (table: string): Promise<number> => {
  const result = await db.execute(sql`SELECT count(*)::int AS n FROM ${sql.identifier(table)}`);
  return Number(result.rows[0]?.n);
};
const merchantIds = async () =>
  (await db.execute(sql`SELECT id FROM merchants ORDER BY id`)).rows.map((row) => row.id);

const venue = sql`ST_SetSRID(ST_MakePoint(${DEMO_VENUE.lon}, ${DEMO_VENUE.lat}), 4326)::geography`;

describe('seed de demo (#104): lo que carga', () => {
  it('carga todo y deja las tablas con datos', () => {
    expect(loaded.counts.comercios).toBe(30);
    expect(loaded.counts.usuarios).toBe(42);
    return Promise.all(
      [
        'merchant_types',
        'users',
        'merchants',
        'stamp_programs',
        'opening_hours',
        'merchant_members',
        'menu_categories',
        'menu_items',
        'rewards',
        'qr_tokens',
        'visits',
        'redemptions',
        'stamps',
        'reviews',
        'review_menu_items',
        'review_photos',
        'review_replies',
        'review_flags',
        'favorites',
        'assistant_queries',
        'places',
      ].map(async (table) => expect(await count(table), table).toBeGreaterThan(0)),
    );
  });

  it('rn04: los comercios A y B quedan a menos de 150 m del lugar de la demo', async () => {
    const result = await db.execute(sql`
      SELECT count(*)::int AS n FROM merchants
      WHERE id IN (${seedId(`merchant:${DEMO_MERCHANT_A}`)}, ${seedId(`merchant:${DEMO_MERCHANT_B}`)})
        AND ST_DWithin(location::geography, ${venue}, 150)`);
    expect(result.rows[0]?.n).toBe(2);
  });

  it('"Cerca tuyo": desde el lugar de la demo, B y A son los primeros comercios', async () => {
    const result = await db.execute(sql`
      SELECT slug FROM merchants ORDER BY location::geography <-> ${venue} LIMIT 2`);
    expect(result.rows.map((row) => row.slug)).toEqual([DEMO_MERCHANT_B, DEMO_MERCHANT_A]);
  });

  it('todas las imágenes guardadas son rutas que la API convierte en URL (RN-17)', async () => {
    const result = await db.execute(sql`
      SELECT photo_url AS path FROM users WHERE photo_url IS NOT NULL
      UNION ALL SELECT logo_url FROM merchants WHERE logo_url IS NOT NULL
      UNION ALL SELECT cover_url FROM merchants WHERE cover_url IS NOT NULL
      UNION ALL SELECT photo_url FROM menu_items WHERE photo_url IS NOT NULL
      UNION ALL SELECT url FROM review_photos`);
    expect(result.rows.length).toBeGreaterThan(300);
    for (const row of result.rows)
      expect(isImagePath(String(row.path)), String(row.path)).toBe(true);
  });

  it('rn02: Ana no tiene visitas hoy y le falta 1 sello para el café de regalo', async () => {
    const ana = seedId(`user:${DEMO_CUSTOMER}`);
    const today = await db.execute(
      sql`SELECT count(*)::int AS n FROM visits WHERE customer_id = ${ana} AND business_date = ${TODAY}::date`,
    );
    expect(today.rows[0]?.n).toBe(0);
    const balance = await db.execute(sql`
      SELECT count(*)::int AS n FROM stamps
      WHERE customer_id = ${ana} AND merchant_id = ${seedId(`merchant:${DEMO_MERCHANT_A}`)}
        AND redemption_id IS NULL AND voided_at IS NULL AND expires_at > ${NOW.toISOString()}::timestamptz`);
    expect(balance.rows[0]?.n).toBe(9);
  });
});

// Las verificaciones tienen que fallar cuando la regla se rompe: si siempre devolvieran "todo
// bien", el seed pasaría con datos inválidos. Cada caso corrompe una fila dentro de una
// transacción que siempre se revierte, y mira qué verificación salta.
class Rollback extends Error {
  failures: string[];
  constructor(failures: string[]) {
    super('rollback');
    this.failures = failures;
  }
}
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function failuresAfter(corrupt: (tx: Tx) => Promise<unknown>): Promise<string[]> {
  try {
    await db.transaction(async (tx) => {
      await corrupt(tx);
      throw new Rollback(await verifySeed(tx, { now: NOW, today: TODAY }));
    });
  } catch (error) {
    if (error instanceof Rollback) return error.failures;
    throw error;
  }
  throw new Error('la transacción tendría que haberse revertido');
}

describe('seed de demo (#104): las verificaciones detectan datos inválidos', () => {
  it('con los datos del seed no falla ninguna', async () => {
    expect(await failuresAfter(() => Promise.resolve())).toEqual([]);
  });

  const ana = seedId(`user:${DEMO_CUSTOMER}`);
  const merchantA = seedId(`merchant:${DEMO_MERCHANT_A}`);
  const cases: [string, RegExp, (tx: Tx) => Promise<unknown>][] = [
    [
      'rn01: una visita sin su sello',
      /RN-01/,
      (tx) => tx.execute(sql`DELETE FROM stamps WHERE id = (SELECT id FROM stamps LIMIT 1)`),
    ],
    [
      'rn40: un día de negocio que no es el de Argentina',
      /RN-40/,
      (tx) =>
        tx.execute(sql`UPDATE visits SET business_date = '2000-01-01'
          WHERE id = (SELECT id FROM visits LIMIT 1)`),
    ],
    [
      'rn09: un canje entregado que consume menos sellos de los que cuesta',
      /RN-09: un canje entregado consume/,
      (tx) =>
        tx.execute(sql`UPDATE stamps SET redemption_id = NULL
          WHERE id = (SELECT id FROM stamps WHERE redemption_id IS NOT NULL LIMIT 1)`),
    ],
    [
      'rn08: un canje entregado por alguien que no es del comercio',
      /RN-08: quien entrega/,
      (tx) =>
        tx.execute(sql`UPDATE redemptions SET delivered_by = (SELECT id FROM users WHERE role = 'admin')
          WHERE id = (SELECT id FROM redemptions WHERE status = 'delivered' LIMIT 1)`),
    ],
    [
      'rn10: una reseña sin ningún plato',
      /RN-10/,
      (tx) =>
        tx.execute(sql`DELETE FROM review_menu_items
          WHERE review_id = (SELECT id FROM reviews LIMIT 1)`),
    ],
    [
      'rn14: un puntaje que no es la suma de las reseñas',
      /RN-14: el puntaje del comercio/,
      (tx) =>
        tx.execute(sql`UPDATE merchants SET score_sum = score_sum + 1
          WHERE id = (SELECT id FROM merchants WHERE score_sum < 5 * review_count LIMIT 1)`),
    ],
    [
      'rn25: una anulación fuera de las 24 h',
      /RN-25: la anulación/,
      (tx) =>
        tx.execute(sql`UPDATE visits SET voided_at = voided_at + interval '3 days'
          WHERE id = (SELECT id FROM visits WHERE voided LIMIT 1)`),
    ],
    [
      'rn22: un usuario sin verificar con actividad',
      /RN-22/,
      (tx) => tx.execute(sql`UPDATE users SET email_verified_at = NULL WHERE id = ${ana}`),
    ],
    [
      'guion: Ana con un sello menos de los 9',
      /Ana tiene 9 sellos/,
      (tx) =>
        tx.execute(sql`DELETE FROM stamps WHERE id = (
          SELECT id FROM stamps WHERE customer_id = ${ana} AND merchant_id = ${merchantA}
            AND redemption_id IS NULL AND voided_at IS NULL AND expires_at > ${NOW.toISOString()}::timestamptz
          LIMIT 1)`),
    ],
    [
      'catálogo (#325): menos de 10 lugares en places',
      /Catálogo \(#325\)/,
      (tx) => tx.execute(sql`DELETE FROM places WHERE id IN (SELECT id FROM places LIMIT 5)`),
    ],
  ];

  it.each(cases)('%s', async (_name, expected, corrupt) => {
    const failures = await failuresAfter(corrupt);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.join('\n')).toMatch(expected);
  });
});

describe('seed de demo (#104): idempotencia y atomicidad', () => {
  it('es idempotente: correrlo de nuevo deja los mismos ids y no duplica filas', async () => {
    const before = {
      merchants: await merchantIds(),
      visits: await count('visits'),
      reviews: await count('reviews'),
    };

    await runSeed(db, { now: NOW, passwordHashes });

    expect(await merchantIds()).toEqual(before.merchants);
    expect(await count('visits')).toBe(before.visits);
    expect(await count('reviews')).toBe(before.reviews);
  });

  it('si falla algo al cargar, revierte y la base queda como estaba', async () => {
    const before = { merchants: await merchantIds(), favorites: await count('favorites') };
    // Un trigger que rechaza los favoritos hace fallar la carga después del TRUNCATE.
    await db.execute(sql`CREATE FUNCTION seed_test_boom() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$`);
    await db.execute(sql`CREATE TRIGGER seed_test_boom BEFORE INSERT ON favorites
      FOR EACH ROW EXECUTE FUNCTION seed_test_boom()`);
    try {
      await expect(runSeed(db, { now: NOW, passwordHashes })).rejects.toThrow();
    } finally {
      await db.execute(sql`DROP TRIGGER seed_test_boom ON favorites`);
      await db.execute(sql`DROP FUNCTION seed_test_boom()`);
    }
    expect(await merchantIds()).toEqual(before.merchants);
    expect(await count('favorites')).toBe(before.favorites);
  });

  it('si beforeLoad falla (por ejemplo, falta una foto), no se borra nada', async () => {
    const before = { merchants: await merchantIds(), visits: await count('visits') };

    await expect(
      runSeed(db, {
        now: NOW,
        passwordHashes,
        beforeLoad: () => Promise.reject(new Error('falta una foto')),
      }),
    ).rejects.toThrow('falta una foto');

    expect(await merchantIds()).toEqual(before.merchants);
    expect(await count('visits')).toBe(before.visits);
  });
});

describe('seed de demo (#104): a cualquier hora', () => {
  it('funciona recargado a cualquier hora, incluida la madrugada', async () => {
    for (const hour of [0, 2, 8, 14, 23]) {
      const now = new Date(Date.UTC(2026, 11, 15, hour + 3, 5));
      await expect(runSeed(db, { now, passwordHashes })).resolves.toBeDefined();
    }
  });
});
