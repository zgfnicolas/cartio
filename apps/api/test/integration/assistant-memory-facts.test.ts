import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import {
  FACT_MAX_PER_CUSTOMER,
  type FactCandidate,
} from '../../src/modules/assistant/assistant-memory-facts.rules.ts';
import { createAssistantMemoryFactsService } from '../../src/modules/assistant/assistant-memory-facts.service.ts';
import { createAssistantMemoryRepository } from '../../src/modules/assistant/assistant-memory.repository.ts';
import { createAssistantMemoryService } from '../../src/modules/assistant/assistant-memory.service.ts';

const db = createDb(inject('databaseUrl'));
const NOW = new Date('2026-12-22T15:00:00.000Z');
const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const logger = { info: () => undefined, warn: () => undefined };

const DIMENSIONS = 384;
/** Vector unitario con peso `weight` en `index` y el resto en `index + 1`: la similitud entre dos es controlable. */
function vector(index: number, mix?: { other: number; weight: number }): number[] {
  const values = new Array<number>(DIMENSIONS).fill(0);
  if (!mix) {
    values[index] = 1;
    return values;
  }
  values[index] = mix.weight;
  values[mix.other] = Math.sqrt(1 - mix.weight ** 2);
  return values;
}

// Cada texto conocido tiene su vector; el resto cae en una dirección propia (similitud 0 entre sí).
const table = new Map<string, number[]>();
let nextDirection = 100;
const embedQuery = (text: string): Promise<number[]> => {
  const known = table.get(text);
  if (known) return Promise.resolve(known);
  const created = vector(nextDirection % DIMENSIONS);
  nextDirection += 1;
  table.set(text, created);
  return Promise.resolve(created);
};

const repository = createAssistantMemoryRepository(db);
const facts = createAssistantMemoryFactsService({
  repository,
  embedQuery,
  logger,
  now: () => NOW,
});
const memory = createAssistantMemoryService({ repository, logger, now: () => NOW });

async function insertUser(id: string, email: string) {
  await db.execute(
    sql`INSERT INTO users (id, email, name, password_hash, role) VALUES (${id}, ${email}, 'Cliente', 'x', 'customer')`,
  );
}

beforeEach(async () => {
  table.clear();
  nextDirection = 100;
  await db.execute(sql`TRUNCATE TABLE assistant_memories, assistant_memory_settings`);
  await db.execute(sql`DELETE FROM users WHERE id IN (${CUSTOMER}, ${OTHER})`);
  await insertUser(CUSTOMER, 'hechos-a@example.com');
  await insertUser(OTHER, 'hechos-b@example.com');
  await memory.setEnabled(CUSTOMER, true);
  await memory.setEnabled(OTHER, true);
});

afterAll(async () => db.$client.end());

const fact = (text: string, overrides: Partial<FactCandidate> = {}): FactCandidate => ({
  text,
  source: 'explicit',
  importance: 2,
  evidence: text.toLowerCase(),
  ...overrides,
});

const write = (customerId: string, candidates: FactCandidate[], extra = {}) =>
  facts.record({
    customerId,
    question: candidates.map((candidate) => candidate.evidence).join(', '),
    candidates,
    ...extra,
  });

const rows = (customerId: string) =>
  db.execute<{ id: string; value: string; kind: string; status: string; seen_count: number }>(
    sql`SELECT id, value, kind, status, seen_count FROM assistant_memories
        WHERE customer_id = ${customerId} AND kind = 'fact' ORDER BY created_at, id`,
  );

describe('datos libres en PostgreSQL (RN-43, #328)', () => {
  it('rn43 guarda un dato libre con embedding y lo recupera por similitud con la pregunta', async () => {
    table.set('Evita los lugares ruidosos', vector(0));
    table.set('un café para trabajar', vector(0, { other: 1, weight: 0.9 }));
    await write(CUSTOMER, [fact('Evita los lugares ruidosos')]);

    const recalled = await facts.recall({
      customerId: CUSTOMER,
      question: 'un café para trabajar',
    });
    expect(recalled).toHaveLength(1);
    expect(recalled[0]?.fact.text).toBe('Evita los lugares ruidosos');
    expect(recalled[0]?.similarity).toBeCloseTo(0.9, 3);
  });

  it('rn43 la búsqueda nunca devuelve datos de otro cliente ni vencidos', async () => {
    table.set('Evita los lugares ruidosos', vector(0));
    table.set('Prefiere mesas al aire libre', vector(0));
    table.set('Le gusta el café de especialidad', vector(0));
    await write(CUSTOMER, [fact('Evita los lugares ruidosos')]);
    await write(OTHER, [fact('Prefiere mesas al aire libre')]);
    await write(CUSTOMER, [fact('Le gusta el café de especialidad')]);
    await db.execute(
      sql`UPDATE assistant_memories SET expires_at = ${NOW.toISOString()}::timestamptz - interval '1 second',
            created_at = ${NOW.toISOString()}::timestamptz - interval '2 days'
          WHERE customer_id = ${CUSTOMER} AND value = 'Le gusta el café de especialidad'`,
    );

    table.set('algo tranquilo', vector(0));
    const recalled = await facts.recall({ customerId: CUSTOMER, question: 'algo tranquilo' });
    expect(recalled.map((item) => item.fact.text)).toEqual(['Evita los lugares ruidosos']);
  });

  it('rn43 un dato casi idéntico refresca el uso en lugar de agregar otro', async () => {
    table.set('Evita los lugares ruidosos', vector(0));
    await write(CUSTOMER, [fact('Evita los lugares ruidosos')]);
    await write(CUSTOMER, [fact('Evita los lugares ruidosos')]);
    const result = await rows(CUSTOMER);
    expect(result.rows).toHaveLength(1);
  });

  it('rn43 un dato deducido repetido otro día de negocio refresca el uso y pasa de pendiente a activo (RN-40)', async () => {
    table.set('Prefiere los cafés tranquilos', vector(0));
    const inferred = fact('Prefiere los cafés tranquilos', { source: 'inferred' });
    const at = (iso: string) =>
      createAssistantMemoryFactsService({
        repository,
        embedQuery,
        logger,
        now: () => new Date(iso),
      });
    const times = () =>
      db.execute<{ status: string; seen_count: number; last_used_at: Date }>(
        sql`SELECT status, seen_count, last_used_at FROM assistant_memories WHERE kind = 'fact'`,
      );
    const record = (service: ReturnType<typeof at>) =>
      service.record({
        customerId: CUSTOMER,
        question: inferred.evidence,
        candidates: [inferred],
      });

    await record(at('2026-12-22T15:00:00.000Z'));
    const [first] = (await times()).rows;
    expect(first).toMatchObject({ status: 'pending', seen_count: 1 });

    // El mismo día de negocio no la activa.
    await record(at('2026-12-22T18:00:00.000Z'));
    expect((await times()).rows[0]).toMatchObject({ status: 'pending', seen_count: 1 });

    // Otro día de Argentina: suma una vista, se activa y se refresca el último uso.
    await record(at('2026-12-23T15:00:00.000Z'));
    const [third] = (await times()).rows;
    expect(third).toMatchObject({ status: 'active', seen_count: 2 });
    expect(new Date(third?.last_used_at ?? 0).getTime()).toBeGreaterThan(
      new Date(first?.last_used_at ?? 0).getTime(),
    );
    expect((await rows(CUSTOMER)).rows).toHaveLength(1);
  });

  it('rn43 una contradicción explícita marcada por el plan reemplaza el texto y el embedding', async () => {
    table.set('Le gustan los lugares ruidosos', vector(0));
    table.set('Evita los lugares ruidosos', vector(0, { other: 1, weight: 0.95 }));
    await write(CUSTOMER, [fact('Le gustan los lugares ruidosos')]);
    const [stored] = (await rows(CUSTOMER)).rows;

    await write(CUSTOMER, [fact('Evita los lugares ruidosos', { contradicts: stored?.id })], {
      offeredIds: new Set([stored?.id]),
    });

    const after = (await rows(CUSTOMER)).rows;
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: stored?.id, value: 'Evita los lugares ruidosos' });
    // El embedding nuevo quedó guardado: la búsqueda ahora lo encuentra por el texto nuevo.
    const recalled = await facts.recall({
      customerId: CUSTOMER,
      question: 'Evita los lugares ruidosos',
    });
    expect(recalled[0]?.fact.id).toBe(stored?.id);
    expect(recalled[0]?.similarity).toBeCloseTo(1, 3);
  });

  it('rn43 no se puede marcar un dato de otro cliente', async () => {
    table.set('Prefiere mesas al aire libre', vector(0));
    table.set('Prefiere mesas adentro', vector(0, { other: 1, weight: 0.95 }));
    await write(OTHER, [fact('Prefiere mesas al aire libre')]);
    const [foreign] = (await rows(OTHER)).rows;

    await write(CUSTOMER, [fact('Prefiere mesas adentro', { contradicts: foreign?.id })], {
      offeredIds: new Set([foreign?.id]),
    });

    expect((await rows(OTHER)).rows[0]?.value).toBe('Prefiere mesas al aire libre');
    expect((await rows(CUSTOMER)).rows.map((row) => row.value)).toEqual(['Prefiere mesas adentro']);
  });

  it('rn43 nunca pasa del tope de datos libres, ni con escrituras simultáneas', async () => {
    const batch = (prefix: string) =>
      [1, 2, 3].map((n) => fact(`Le gusta el plato ${prefix} número ${n} de la casa`));
    await Promise.all(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((p) => write(CUSTOMER, batch(p))),
    );
    const count = (await rows(CUSTOMER)).rows.length;
    expect(count).toBe(FACT_MAX_PER_CUSTOMER);
  });

  it('rn43 al pasar el tope se borra el de menor puntaje y se conserva el más importante', async () => {
    for (let n = 1; n <= FACT_MAX_PER_CUSTOMER; n += 1) {
      await write(CUSTOMER, [fact(`Le gusta el plato número ${n} de la casa`, { importance: 2 })]);
    }
    expect((await rows(CUSTOMER)).rows).toHaveLength(FACT_MAX_PER_CUSTOMER);

    // Menos importante que todos: el que sobra es el recién llegado.
    await write(CUSTOMER, [fact('Prefiere el servicio rápido siempre', { importance: 1 })]);
    let values = (await rows(CUSTOMER)).rows.map((row) => row.value);
    expect(values).toHaveLength(FACT_MAX_PER_CUSTOMER);
    expect(values).not.toContain('Prefiere el servicio rápido siempre');

    // Más importante que todos: entra y sale uno de los de menor puntaje.
    await write(CUSTOMER, [fact('Nunca come en lugares con humo', { importance: 3 })]);
    values = (await rows(CUSTOMER)).rows.map((row) => row.value);
    expect(values).toHaveLength(FACT_MAX_PER_CUSTOMER);
    expect(values).toContain('Nunca come en lugares con humo');
  });

  it('rn43 apagar la memoria borra los datos libres y no se vuelve a guardar nada', async () => {
    await write(CUSTOMER, [fact('Evita los lugares ruidosos')]);
    await write(OTHER, [fact('Prefiere mesas al aire libre')]);
    await memory.setEnabled(CUSTOMER, false);

    expect((await rows(CUSTOMER)).rows).toEqual([]);
    expect((await rows(OTHER)).rows).toHaveLength(1);
    expect(await write(CUSTOMER, [fact('Le gusta el café de especialidad')])).toEqual({
      operations: 0,
    });
    expect((await rows(CUSTOMER)).rows).toEqual([]);
  });

  it('rn43 el listado del cliente trae sus datos libres y nunca los de otro', async () => {
    await write(CUSTOMER, [fact('Evita los lugares ruidosos')]);
    await write(OTHER, [fact('Prefiere mesas al aire libre')]);

    const list = await memory.list(CUSTOMER);

    expect(list.facts.map((item) => item.text)).toEqual(['Evita los lugares ruidosos']);
    expect(list.memories).toEqual([]);
    expect(JSON.stringify(list)).not.toContain('Prefiere mesas al aire libre');
  });

  it('rn43 un cliente solo borra sus datos libres y el listado de preferencias no los incluye', async () => {
    await write(CUSTOMER, [fact('Evita los lugares ruidosos')]);
    const [stored] = (await rows(CUSTOMER)).rows;

    expect(await memory.deleteOne(OTHER, stored?.id ?? '')).toBe(false);
    expect((await memory.list(CUSTOMER)).memories).toEqual([]);
    expect(await memory.deleteOne(CUSTOMER, stored?.id ?? '')).toBe(true);
    expect((await rows(CUSTOMER)).rows).toEqual([]);
  });
});
