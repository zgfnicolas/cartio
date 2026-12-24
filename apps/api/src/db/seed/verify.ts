// Verificación del seed de demo (#104). Corre dentro de la transacción, después de cargar todo: si
// una regla de negocio no se cumple, el seed falla y no deja nada a medias. Las CHECK y las FK de
// la base cubren lo que ya impone el esquema; acá van las reglas que solo cumple el servicio
// (RN-01, RN-02, RN-08, RN-09, RN-10 a RN-13, RN-18, RN-22, RN-26, RN-27, RN-40), los agregados
// que no calcula ningún trigger y lo que pide el guion de la demo.
import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '../client.ts';
import { DEMO_MERCHANT_A, DEMO_MERCHANT_B, DEMO_VENUE } from './catalog/merchants.ts';
import { DEMO_CUSTOMER, DEMO_OWNER, DEMO_STAFF } from './catalog/people.ts';
import { DEMO_ANA_BALANCE } from './generate-activity.ts';
import { BUSINESS_TZ } from './generate.ts';
import { seedId } from './ids.ts';

type Executor = Pick<Db, 'execute'>;

interface Check {
  name: string;
  query: SQL;
  ok: (value: number) => boolean;
  expected: string;
}

const none = (name: string, query: SQL): Check => ({
  name,
  query,
  ok: (value) => value === 0,
  expected: '0',
});
const atLeast = (name: string, query: SQL, min: number): Check => ({
  name,
  query,
  ok: (value) => value >= min,
  expected: `al menos ${min}`,
});
const exactly = (name: string, query: SQL, wanted: number): Check => ({
  name,
  query,
  ok: (value) => value === wanted,
  expected: String(wanted),
});

export interface VerifyOptions {
  now: Date;
  /** Día de negocio de hoy, `YYYY-MM-DD`. */
  today: string;
}

export function buildChecks({ now, today }: VerifyOptions): Check[] {
  const ana = seedId(`user:${DEMO_CUSTOMER}`);
  const bruno = seedId(`user:${DEMO_STAFF}`);
  const carla = seedId(`user:${DEMO_OWNER}`);
  const merchantA = seedId(`merchant:${DEMO_MERCHANT_A}`);
  const merchantB = seedId(`merchant:${DEMO_MERCHANT_B}`);
  const asado = seedId(`item:${DEMO_MERCHANT_B}:asado-de-tira`);
  const at = now.toISOString();
  const venue = sql`ST_SetSRID(ST_MakePoint(${DEMO_VENUE.lon}, ${DEMO_VENUE.lat}), 4326)::geography`;

  return [
    // ── Visitas, sellos y canjes ──────────────────────────────────────────────
    none(
      'RN-01: toda visita tiene su sello',
      sql`SELECT count(*)::int FROM visits v WHERE NOT EXISTS (SELECT 1 FROM stamps s WHERE s.visit_id = v.id)`,
    ),
    none(
      'RN-40: el día de negocio es el de Argentina',
      sql`SELECT count(*)::int FROM visits WHERE business_date <> (created_at AT TIME ZONE ${BUSINESS_TZ})::date`,
    ),
    none(
      'RN-08: quien valida la visita es del comercio',
      sql`SELECT count(*)::int FROM visits v WHERE NOT EXISTS (
        SELECT 1 FROM merchant_members m WHERE m.user_id = v.staff_id AND m.merchant_id = v.merchant_id)`,
    ),
    none(
      'RN-08: ningún miembro del comercio es cliente en él',
      sql`SELECT count(*)::int FROM visits v WHERE EXISTS (
        SELECT 1 FROM merchant_members m WHERE m.user_id = v.customer_id AND m.merchant_id = v.merchant_id)`,
    ),
    none(
      'RN-03: el token coincide con el método y está usado',
      sql`SELECT count(*)::int FROM visits v JOIN qr_tokens t ON t.jti = v.token_jti
        WHERE t.used_at IS NULL
          OR (v.method = 'customer_shows' AND t.type <> 'customer')
          OR (v.method = 'customer_scans' AND t.type <> 'merchant')`,
    ),
    none(
      'RN-03: el token se usó entre que se emitió y que venció',
      sql`SELECT count(*)::int FROM qr_tokens WHERE used_at IS NOT NULL
        AND (used_at < issued_at OR used_at > expires_at)`,
    ),
    none(
      'RN-22: nadie sin verificar tiene visitas, canjes, reseñas, favoritos ni consultas',
      sql`SELECT count(*)::int FROM users u WHERE u.email_verified_at IS NULL AND (
        EXISTS (SELECT 1 FROM visits x WHERE x.customer_id = u.id)
        OR EXISTS (SELECT 1 FROM redemptions x WHERE x.customer_id = u.id)
        OR EXISTS (SELECT 1 FROM reviews x WHERE x.customer_id = u.id)
        OR EXISTS (SELECT 1 FROM favorites x WHERE x.customer_id = u.id)
        OR EXISTS (SELECT 1 FROM assistant_queries x WHERE x.customer_id = u.id))`,
    ),
    none(
      'RN-27: el admin no es cliente de nada (visitas, canjes, reseñas, favoritos ni consultas)',
      sql`SELECT count(*)::int FROM users u WHERE u.role = 'admin' AND (
        EXISTS (SELECT 1 FROM visits x WHERE x.customer_id = u.id)
        OR EXISTS (SELECT 1 FROM redemptions x WHERE x.customer_id = u.id)
        OR EXISTS (SELECT 1 FROM reviews x WHERE x.customer_id = u.id)
        OR EXISTS (SELECT 1 FROM favorites x WHERE x.customer_id = u.id)
        OR EXISTS (SELECT 1 FROM assistant_queries x WHERE x.customer_id = u.id))`,
    ),
    none(
      'RN-08: ningún miembro del comercio reseña ni canjea en él',
      sql`SELECT count(*)::int FROM (
        SELECT customer_id, merchant_id FROM reviews
        UNION ALL SELECT customer_id, merchant_id FROM redemptions) x
        WHERE EXISTS (SELECT 1 FROM merchant_members m
          WHERE m.user_id = x.customer_id AND m.merchant_id = x.merchant_id)`,
    ),
    none(
      'RN-08: quien entrega un canje es del comercio',
      sql`SELECT count(*)::int FROM redemptions r WHERE r.status = 'delivered' AND (
        r.delivered_by IS NULL OR NOT EXISTS (SELECT 1 FROM merchant_members m
          WHERE m.user_id = r.delivered_by AND m.merchant_id = r.merchant_id))`,
    ),
    none(
      'RN-27: el admin no es dueño ni empleado',
      sql`SELECT count(*)::int FROM merchant_members m JOIN users u ON u.id = m.user_id WHERE u.role = 'admin'`,
    ),
    none(
      'RN-09: un canje entregado consume tantos sellos como cuesta',
      sql`SELECT count(*)::int FROM redemptions r WHERE r.status = 'delivered'
        AND (SELECT count(*) FROM stamps s WHERE s.redemption_id = r.id) <> r.stamp_cost`,
    ),
    none(
      'RN-09: un canje consume los sellos que vencen primero',
      // Un sello libre y vigente al momento de la entrega que vence antes que uno consumido.
      sql`SELECT count(*)::int FROM redemptions r
        JOIN stamps used ON used.redemption_id = r.id
        JOIN stamps free ON free.customer_id = r.customer_id AND free.merchant_id = r.merchant_id
        WHERE r.status = 'delivered' AND free.redemption_id IS NULL AND free.voided_at IS NULL
          AND free.created_at <= r.delivered_at AND free.expires_at > r.delivered_at
          AND free.expires_at < used.expires_at`,
    ),
    none(
      'RN-09: un canje no consume sellos que ya habían vencido ni anulados',
      sql`SELECT count(*)::int FROM redemptions r JOIN stamps s ON s.redemption_id = r.id
        WHERE s.expires_at <= r.delivered_at OR s.voided_at IS NOT NULL`,
    ),
    none(
      'RN-09: solo los canjes entregados consumen sellos',
      sql`SELECT count(*)::int FROM stamps s JOIN redemptions r ON r.id = s.redemption_id WHERE r.status <> 'delivered'`,
    ),
    none(
      'RN-07: ningún canje queda pendiente (vencen a los 15 minutos)',
      sql`SELECT count(*)::int FROM redemptions WHERE status = 'pending'`,
    ),
    none(
      'RN-26: una recompensa activa no apunta a un plato archivado',
      sql`SELECT count(*)::int FROM rewards r JOIN menu_items i ON i.id = r.menu_item_id
        WHERE r.active AND i.archived_at IS NOT NULL`,
    ),

    // ── Reseñas ───────────────────────────────────────────────────────────────
    none(
      'RN-10: toda reseña tiene al menos un plato',
      sql`SELECT count(*)::int FROM reviews r WHERE NOT EXISTS (SELECT 1 FROM review_menu_items i WHERE i.review_id = r.id)`,
    ),
    none(
      'RN-12: la reseña se escribe después de la visita y dentro de los 7 días',
      sql`SELECT count(*)::int FROM reviews r JOIN visits v ON v.id = r.visit_id
        WHERE r.created_at < v.created_at OR r.created_at > v.created_at + interval '7 days'`,
    ),
    none(
      'RN-13: la edición cae dentro de las 48 h',
      sql`SELECT count(*)::int FROM reviews WHERE edited_at IS NOT NULL
        AND (edited_at < created_at OR edited_at > created_at + interval '48 hours')`,
    ),
    none(
      'RN-18: responde el dueño del comercio y solo en reseñas publicadas',
      sql`SELECT count(*)::int FROM review_replies p JOIN reviews r ON r.id = p.review_id
        WHERE r.status <> 'published' OR r.deleted_at IS NOT NULL OR NOT EXISTS (
          SELECT 1 FROM merchant_members m
          WHERE m.user_id = p.user_id AND m.merchant_id = r.merchant_id AND m.role = 'owner')`,
    ),
    none(
      'RN-25: toda reseña de una visita anulada tiene su denuncia',
      sql`SELECT count(*)::int FROM reviews r JOIN visits v ON v.id = r.visit_id
        WHERE v.voided AND NOT EXISTS (SELECT 1 FROM review_flags f WHERE f.review_id = r.id)`,
    ),
    none(
      'RN-25: la anulación la hace el dueño dentro de las 24 h de la visita',
      sql`SELECT count(*)::int FROM visits v WHERE v.voided AND (
        v.voided_at < v.created_at OR v.voided_at > v.created_at + interval '24 hours'
        OR NOT EXISTS (SELECT 1 FROM merchant_members m
          WHERE m.user_id = v.voided_by AND m.merchant_id = v.merchant_id AND m.role = 'owner'))`,
    ),
    none(
      'RN-25: el sello de una visita anulada está anulado, y el de una vigente no',
      sql`SELECT count(*)::int FROM stamps s JOIN visits v ON v.id = s.visit_id
        WHERE v.voided <> (s.voided_at IS NOT NULL)`,
    ),
    none(
      'RN-25: la reseña de una visita anulada es anterior a la anulación',
      sql`SELECT count(*)::int FROM reviews r JOIN visits v ON v.id = r.visit_id
        WHERE v.voided AND r.created_at >= v.voided_at`,
    ),
    none(
      'RN-14: el puntaje del comercio es la suma de sus reseñas publicadas',
      sql`SELECT count(*)::int FROM merchants m CROSS JOIN LATERAL (
          SELECT count(*)::int AS total, COALESCE(sum(r.overall), 0)::int AS points FROM reviews r
          WHERE r.merchant_id = m.id AND r.status = 'published' AND r.deleted_at IS NULL) t
        WHERE m.review_count <> t.total OR m.score_sum <> t.points`,
    ),
    none(
      'RN-14: el puntaje del plato es la suma de sus reseñas publicadas',
      sql`SELECT count(*)::int FROM menu_items i CROSS JOIN LATERAL (
          SELECT count(*)::int AS total, COALESCE(sum(ri.score), 0)::int AS points
          FROM review_menu_items ri JOIN reviews r ON r.id = ri.review_id
          WHERE ri.menu_item_id = i.id AND r.status = 'published' AND r.deleted_at IS NULL) t
        WHERE i.review_count <> t.total OR i.score_sum <> t.points`,
    ),

    // ── Guion de la demo (docs/demo-script.md) ────────────────────────────────
    exactly(
      'Guion: Ana tiene 9 sellos vigentes en el comercio A',
      sql`SELECT count(*)::int FROM stamps WHERE customer_id = ${ana} AND merchant_id = ${merchantA}
        AND redemption_id IS NULL AND voided_at IS NULL AND expires_at > ${at}::timestamptz`,
      DEMO_ANA_BALANCE,
    ),
    none(
      'Guion (RN-02): Ana no tiene ninguna visita hoy',
      sql`SELECT count(*)::int FROM visits WHERE customer_id = ${ana} AND business_date = ${today}::date`,
    ),
    exactly(
      'Guion: Bruno es empleado de A y B, y Carla dueña de A',
      sql`SELECT count(*)::int FROM merchant_members
        WHERE (user_id = ${bruno} AND role = 'staff' AND merchant_id IN (${merchantA}, ${merchantB}))
           OR (user_id = ${carla} AND role = 'owner' AND merchant_id = ${merchantA})`,
      3,
    ),
    exactly(
      'Guion (RN-04): A y B están a menos de 150 m del lugar de la demo',
      sql`SELECT count(*)::int FROM merchants WHERE id IN (${merchantA}, ${merchantB})
        AND ST_DWithin(location::geography, ${venue}, 150)`,
      2,
    ),
    exactly(
      'Guion: A y B abren las 24 h los 7 días',
      sql`SELECT count(*)::int FROM opening_hours WHERE merchant_id IN (${merchantA}, ${merchantB})
        AND opens_at = '00:00' AND closes_at = '00:00'`,
      14,
    ),
    atLeast(
      'Guion (RN-14): al menos 2 comercios "Nuevo" (menos de 3 reseñas)',
      sql`SELECT count(*)::int FROM merchants WHERE review_count < 3`,
      2,
    ),
    none(
      'Guion (RN-14): solo son "Nuevo" los comercios recién sumados',
      sql`SELECT count(*)::int FROM merchants WHERE review_count < 3 AND created_at < ${at}::timestamptz - interval '30 days'`,
    ),
    atLeast(
      'Guion: al menos 3 cafeterías con 4 estrellas o más',
      sql`SELECT count(*)::int FROM merchants WHERE type_slug = 'cafe' AND review_count >= 3
        AND score_sum::numeric / review_count >= 4`,
      3,
    ),
    atLeast(
      'Guion: el comercio A tiene al menos 3 reseñas con fotos',
      sql`SELECT count(DISTINCT r.id)::int FROM reviews r JOIN review_photos p ON p.review_id = r.id
        WHERE r.merchant_id = ${merchantA} AND r.status = 'published' AND r.deleted_at IS NULL`,
      3,
    ),
    atLeast(
      'Guion: el asado del comercio B tiene al menos 8 reseñas publicadas',
      sql`SELECT count(DISTINCT r.id)::int FROM reviews r JOIN review_menu_items i ON i.review_id = r.id
        WHERE i.menu_item_id = ${asado} AND r.status = 'published' AND r.deleted_at IS NULL`,
      8,
    ),
    atLeast(
      'Catálogo (#325): al menos 10 lugares cargados en places',
      sql`SELECT count(*)::int FROM places`,
      10,
    ),
    atLeast(
      'Comprensión (#331): al menos 20 sinónimos cargados en search_synonyms',
      sql`SELECT count(*)::int FROM search_synonyms`,
      20,
    ),
  ];
}

/** Corre todas las verificaciones; devuelve un texto por cada una que falla. */
export async function verifySeed(db: Executor, options: VerifyOptions): Promise<string[]> {
  const failures: string[] = [];
  for (const check of buildChecks(options)) {
    const result = await db.execute(check.query);
    const row = result.rows[0];
    const value = Number(Object.values(row ?? {})[0]);
    if (!check.ok(value)) {
      failures.push(
        `${check.name}: dio ${Number.isNaN(value) ? '?' : value}, se esperaba ${check.expected}`,
      );
    }
  }
  return failures;
}
