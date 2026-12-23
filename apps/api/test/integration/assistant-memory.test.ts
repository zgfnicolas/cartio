import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import { createAssistantMemoryRepository } from '../../src/modules/assistant/assistant-memory.repository.ts';
import { createAssistantMemoryService } from '../../src/modules/assistant/assistant-memory.service.ts';

const db = createDb(inject('databaseUrl'));
const NOW = new Date('2026-12-22T15:00:00.000Z');
const CUSTOMER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const logger = { info: () => undefined, warn: () => undefined };

const repository = createAssistantMemoryRepository(db);
const service = createAssistantMemoryService({ repository, logger, now: () => NOW });

async function insertUser(id: string, email: string) {
  await db.execute(
    sql`INSERT INTO users (id, email, name, password_hash, role) VALUES (${id}, ${email}, 'Cliente', 'x', 'customer')`,
  );
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE assistant_memories, assistant_memory_settings`);
  await db.execute(sql`DELETE FROM users WHERE id IN (${CUSTOMER}, ${OTHER})`);
  await insertUser(CUSTOMER, 'memoria-a@example.com');
  await insertUser(OTHER, 'memoria-b@example.com');
});

afterAll(async () => db.$client.end());

const ask = (question: string, evidence: string, overrides = {}) => ({
  customerId: CUSTOMER,
  question,
  candidates: [
    {
      key: 'diet',
      value: 'vegan',
      polarity: 'positive',
      source: 'explicit',
      evidence,
      ...overrides,
    },
  ] as never,
});

describe('memoria de preferencias en PostgreSQL (RN-43)', () => {
  it('rn43 está apagada por defecto y no guarda nada', async () => {
    expect(await service.isEnabled(CUSTOMER)).toBe(false);
    await service.record(ask('Soy vegano', 'soy vegano'));
    expect(await repository.list(CUSTOMER)).toEqual([]);
  });

  it('rn43 activada guarda, modifica y borra por negación', async () => {
    await service.setEnabled(CUSTOMER, true);
    await service.record(ask('Soy vegano', 'soy vegano'));
    expect(await repository.list(CUSTOMER)).toHaveLength(1);

    await service.record(ask('Ahora soy vegetariano', 'soy vegetariano', { value: 'vegetarian' }));
    const rows = await repository.list(CUSTOMER);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.value).toBe('vegetarian');

    await service.record(
      ask('Ya no soy vegetariano', 'ya no soy vegetariano', {
        value: 'vegetarian',
        polarity: 'negative',
      }),
    );
    expect(await repository.list(CUSTOMER)).toEqual([]);
  });

  it('rn43 los índices parciales impiden dos filas activas de una clave de un solo valor', async () => {
    await service.setEnabled(CUSTOMER, true);
    const insert = (value: string) =>
      db.execute(
        sql`INSERT INTO assistant_memories (customer_id, key, value, source, status, last_seen_day, expires_at)
            VALUES (${CUSTOMER}, 'diet', ${value}, 'explicit', 'active', '2026-12-22', now() + interval '1 day')`,
      );
    await insert('vegan');
    await expect(insert('vegetarian')).rejects.toThrow();
  });

  it('rn43 avoid admite varios valores activos pero no el mismo valor dos veces', async () => {
    await service.setEnabled(CUSTOMER, true);
    const insert = (value: string) =>
      db.execute(
        sql`INSERT INTO assistant_memories (customer_id, key, value, source, status, last_seen_day, expires_at)
            VALUES (${CUSTOMER}, 'avoid', ${value}, 'explicit', 'active', '2026-12-22', now() + interval '1 day')`,
      );
    await insert('maní');
    await insert('cebolla');
    await expect(insert('maní')).rejects.toThrow();
  });

  it('rn43 apagar borra todo y no toca las preferencias de otro cliente', async () => {
    await service.setEnabled(CUSTOMER, true);
    await service.setEnabled(OTHER, true);
    await service.record(ask('Soy vegano', 'soy vegano'));
    await service.record({ ...ask('Soy vegano', 'soy vegano'), customerId: OTHER });
    await service.setEnabled(CUSTOMER, false);
    expect(await repository.list(CUSTOMER)).toEqual([]);
    expect(await repository.list(OTHER)).toHaveLength(1);
  });

  it('rn43 un cliente no puede borrar la preferencia de otro', async () => {
    await service.setEnabled(OTHER, true);
    await service.record({ ...ask('Soy vegano', 'soy vegano'), customerId: OTHER });
    const [row] = await repository.list(OTHER);
    expect(await service.deleteOne(CUSTOMER, row?.id ?? '')).toBe(false);
    expect(await repository.list(OTHER)).toHaveLength(1);
  });

  it('rn43 una preferencia vencida se limpia en la próxima escritura', async () => {
    await service.setEnabled(CUSTOMER, true);
    await db.execute(
      sql`INSERT INTO assistant_memories (customer_id, key, value, source, status, last_seen_day, created_at, expires_at)
          VALUES (${CUSTOMER}, 'avoid', 'maní', 'explicit', 'active', '2026-09-01', '2026-09-01', '2026-12-01')`,
    );
    await service.record({ customerId: CUSTOMER, question: 'Hola', candidates: [] });
    expect(await repository.list(CUSTOMER)).toEqual([]);
  });

  it('rn43 los checks rechazan una clave fuera de la lista y un explícito pendiente', async () => {
    await expect(
      db.execute(
        sql`INSERT INTO assistant_memories (customer_id, key, value, source, status, last_seen_day, expires_at)
            VALUES (${CUSTOMER}, 'role', 'admin', 'explicit', 'active', '2026-12-22', now() + interval '1 day')`,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`INSERT INTO assistant_memories (customer_id, key, value, source, status, last_seen_day, expires_at)
            VALUES (${CUSTOMER}, 'diet', 'vegan', 'explicit', 'pending', '2026-12-22', now() + interval '1 day')`,
      ),
    ).rejects.toThrow();
  });

  it('rn43 los datos libres exigen embedding, importancia y largo propio y no tienen clave', async () => {
    const vector = `[${Array.from({ length: 384 }, (_, index) => (index === 0 ? 1 : 0)).join(',')}]`;
    const insertFact = (
      text: string,
      extra = '',
      embedding: string | null = vector,
      importance = 2,
    ) =>
      db.execute(
        sql.raw(
          `INSERT INTO assistant_memories (customer_id, kind, key, value, source, status, last_seen_day, expires_at, embedding, importance${extra ? ', ' + extra.split('=')[0] : ''})
           VALUES ('${CUSTOMER}', 'fact', ${extra ? "'diet'" : 'NULL'}, '${text}', 'explicit', 'active', '2026-12-22', now() + interval '1 day', ${embedding ? `'${embedding}'` : 'NULL'}, ${importance}${extra ? ', ' + extra.split('=')[1] : ''})`,
        ),
      );

    await insertFact('Evita lugares ruidosos');
    // Varios datos libres parecidos conviven: no hay unicidad por valor.
    await insertFact('Evita lugares ruidosos');
    await expect(insertFact('Evita lugares ruidosos', '', null)).rejects.toThrow();
    await expect(insertFact('Evita lugares ruidosos', '', vector, 4)).rejects.toThrow();
    await expect(insertFact('corto')).rejects.toThrow();
    await expect(insertFact('x'.repeat(161))).rejects.toThrow();
    await expect(insertFact('Evita lugares ruidosos', 'seen_count=1')).rejects.toThrow();
  });

  it('rn43 una preferencia no admite embedding, importancia ni quedar sin clave', async () => {
    const vector = `[${Array.from({ length: 384 }, () => 0).join(',')}]`;
    await expect(
      db.execute(
        sql.raw(
          `INSERT INTO assistant_memories (customer_id, key, value, source, status, last_seen_day, expires_at, embedding)
           VALUES ('${CUSTOMER}', 'diet', 'vegan', 'explicit', 'active', '2026-12-22', now() + interval '1 day', '${vector}')`,
        ),
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`INSERT INTO assistant_memories (customer_id, key, value, source, status, last_seen_day, expires_at, importance)
            VALUES (${CUSTOMER}, 'diet', 'vegan', 'explicit', 'active', '2026-12-22', now() + interval '1 day', 2)`,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`INSERT INTO assistant_memories (customer_id, key, value, source, status, last_seen_day, expires_at)
            VALUES (${CUSTOMER}, NULL, 'vegan', 'explicit', 'active', '2026-12-22', now() + interval '1 day')`,
      ),
    ).rejects.toThrow();
  });

  it('rn43 el listado de preferencias ignora los datos libres', async () => {
    const vector = `[${Array.from({ length: 384 }, () => 0).join(',')}]`;
    await db.execute(
      sql.raw(
        `INSERT INTO assistant_memories (customer_id, kind, key, value, source, status, last_seen_day, expires_at, embedding, importance)
         VALUES ('${CUSTOMER}', 'fact', NULL, 'Evita lugares ruidosos', 'explicit', 'active', '2026-12-22', now() + interval '1 day', '${vector}', 2)`,
      ),
    );
    expect(await repository.list(CUSTOMER)).toEqual([]);
  });

  it('rn43 una deducida pasa de pendiente a activa al repetirse otro día de negocio', async () => {
    let at = NOW;
    const clocked = createAssistantMemoryService({ repository, logger, now: () => at });
    await clocked.setEnabled(CUSTOMER, true);
    const inferred = ask('Quiero algo vegano de siempre', 'algo vegano de siempre', {
      source: 'inferred',
    });

    await clocked.record(inferred);
    expect((await repository.list(CUSTOMER)).map((row) => row.status)).toEqual(['pending']);

    // El mismo día de negocio no la activa.
    at = new Date(NOW.getTime() + 60 * 60_000);
    await clocked.record(inferred);
    expect((await repository.list(CUSTOMER)).map((row) => row.status)).toEqual(['pending']);

    at = new Date(NOW.getTime() + 24 * 60 * 60_000);
    await clocked.record(inferred);
    const rows = await repository.list(CUSTOMER);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'active', seenCount: 2 });
  });

  it('rn43 nunca pasa del tope de 20 preferencias por cliente', async () => {
    await service.setEnabled(CUSTOMER, true);
    for (let index = 1; index <= 22; index += 1) {
      await service.record(
        ask(`No como plato${index}`, `no como plato${index}`, {
          key: 'avoid',
          value: `plato${index}`,
        }),
      );
    }
    expect(await repository.list(CUSTOMER)).toHaveLength(20);
  });

  it('rn43 apagar mientras se escribe no deja preferencias huérfanas', async () => {
    for (let round = 0; round < 5; round += 1) {
      await service.setEnabled(CUSTOMER, true);
      await Promise.all([
        service.record(ask('Soy vegano', 'soy vegano')),
        service.setEnabled(CUSTOMER, false),
      ]);
      expect(await service.isEnabled(CUSTOMER)).toBe(false);
      expect(await repository.list(CUSTOMER)).toEqual([]);
    }
  });

  it('rn43 dos escrituras simultáneas de la misma clave no duplican ni rompen', async () => {
    await service.setEnabled(CUSTOMER, true);
    const results = await Promise.allSettled([
      service.record(ask('Soy vegano', 'soy vegano')),
      service.record(ask('Soy vegano', 'soy vegano')),
    ]);
    // Una de las dos puede perder la carrera contra el índice único; nunca quedan dos filas.
    expect(results.some((result) => result.status === 'fulfilled')).toBe(true);
    expect(await repository.list(CUSTOMER)).toHaveLength(1);
  });
});
