// Carga el seed de demo (#104): vacía todas las tablas, inserta lo que arma `generateSeed` y
// verifica las reglas, todo en **una transacción**: si algo falla no queda la base a medias.
import { getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../client.ts';
import * as schema from '../schema/index.ts';
import { createClock } from './clock.ts';
import { BUSINESS_TZ, generateSeed, type SeedData } from './generate.ts';
import { verifySeed } from './verify.ts';

export interface RunSeedOptions {
  now: Date;
  passwordHashes: { demo: string; admin: string };
  /**
   * Se ejecuta con los datos ya generados y **antes** de vaciar la base: si falla (por ejemplo,
   * falta una foto), no se borra nada. Acá se suben las imágenes (`images.ts`).
   */
  beforeLoad?: ((data: SeedData) => Promise<void>) | undefined;
}

// Un insert con demasiados parámetros falla (PostgreSQL admite 65 535): se manda por tandas.
const BATCH_SIZE = 500;

export type SeedCounts = Record<string, number>;

export interface SeedResult {
  data: SeedData;
  counts: SeedCounts;
}

export async function runSeed(db: Db, options: RunSeedOptions): Promise<SeedResult> {
  const data = generateSeed(options);
  await options.beforeLoad?.(data);
  const clock = createClock(options.now, BUSINESS_TZ);

  await db.transaction(async (tx) => {
    // Todas las tablas del esquema, sacadas del propio esquema: sin nombres a mano.
    const schemaExports: unknown[] = Object.values(schema);
    const tables = schemaExports.filter((value): value is PgTable => is(value, PgTable));
    const names = sql.join(
      tables.map((table) => sql.identifier(getTableName(table))),
      sql`, `,
    );
    await tx.execute(sql`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);

    const insertAll = async <T extends PgTable>(table: T, rows: T['$inferInsert'][]) => {
      for (let start = 0; start < rows.length; start += BATCH_SIZE) {
        await tx.insert(table).values(rows.slice(start, start + BATCH_SIZE));
      }
    };

    // Orden de las claves foráneas: lo que otros apuntan va primero.
    await insertAll(schema.merchantTypes, data.merchantTypes);
    await insertAll(schema.users, data.users);
    await insertAll(schema.merchants, data.merchantRows);
    await insertAll(schema.stampPrograms, data.stampPrograms);
    await insertAll(schema.openingHours, data.openingHours);
    await insertAll(schema.merchantMembers, data.members);
    await insertAll(schema.menuCategories, data.categories);
    await insertAll(schema.menuItems, data.menuItems);
    await insertAll(schema.rewards, data.rewards);
    await insertAll(schema.qrTokens, data.qrTokens);
    await insertAll(schema.visits, data.visits);
    await insertAll(schema.redemptions, data.redemptions);
    await insertAll(schema.stamps, data.stamps);
    await insertAll(schema.reviews, data.reviews);
    await insertAll(schema.reviewMenuItems, data.reviewMenuItems);
    await insertAll(schema.reviewPhotos, data.reviewPhotos);
    await insertAll(schema.reviewReplies, data.reviewReplies);
    await insertAll(schema.reviewFlags, data.reviewFlags);
    await insertAll(schema.favorites, data.favorites);
    await insertAll(schema.places, data.places);
    await insertAll(schema.searchSynonyms, data.searchSynonyms);
    await insertAll(schema.assistantQueries, data.assistantQueries);

    const failures = await verifySeed(tx, { now: options.now, today: clock.today });
    if (failures.length > 0) {
      // Lanzar revierte la transacción: la base queda como estaba.
      throw new Error(`El seed no cumple las reglas:\n- ${failures.join('\n- ')}`);
    }
  });

  return { data, counts: countRows(data) };
}

function countRows(data: SeedData): SeedCounts {
  return {
    usuarios: data.users.length,
    comercios: data.merchantRows.length,
    platos: data.menuItems.length,
    recompensas: data.rewards.length,
    visitas: data.visits.length,
    sellos: data.stamps.length,
    canjes: data.redemptions.length,
    reseñas: data.reviews.length,
    'fotos de reseñas': data.reviewPhotos.length,
    respuestas: data.reviewReplies.length,
    denuncias: data.reviewFlags.length,
    favoritos: data.favorites.length,
    lugares: data.places.length,
    sinónimos: data.searchSynonyms.length,
    imágenes: data.images.length,
  };
}
