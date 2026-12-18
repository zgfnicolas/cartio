import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../db/client.ts';
import { menuItems, rewards } from '../../db/schema/index.ts';
import { loadFeaturedRewardsByMerchant } from './merchants-listing-filters.repository.ts';

type RewardRow = { merchantId: string; name: string; stampCost: number };

function mockDb(rows: RewardRow[]) {
  const orderBy = vi.fn<(...orders: SQL[]) => Promise<RewardRow[]>>().mockResolvedValue(rows);
  const where = vi
    .fn<(condition: SQL | undefined) => { orderBy: typeof orderBy }>()
    .mockReturnValue({ orderBy });
  const innerJoin = vi
    .fn<(...args: unknown[]) => { where: typeof where }>()
    .mockReturnValue({ where });
  const from = vi
    .fn<(...args: unknown[]) => { innerJoin: typeof innerJoin }>()
    .mockReturnValue({ innerJoin });
  const select = vi.fn<(...fields: unknown[]) => { from: typeof from }>().mockReturnValue({ from });

  return { db: { select } as unknown as Db, select, from, innerJoin, where, orderBy };
}

describe('loadFeaturedRewardsByMerchant', () => {
  it('rn26 filtra recompensas activas y productos no archivados, y elige el menor costo', async () => {
    const firstMerchantId = '00000000-0000-4000-8000-000000000001';
    const secondMerchantId = '00000000-0000-4000-8000-000000000002';
    const { db, select, from, innerJoin, where, orderBy } = mockDb([
      { merchantId: firstMerchantId, name: 'Café', stampCost: 5 },
      { merchantId: secondMerchantId, name: 'Chipa', stampCost: 8 },
      { merchantId: firstMerchantId, name: 'Tostado', stampCost: 10 },
    ]);

    const rewardsByMerchant = await loadFeaturedRewardsByMerchant(db, [
      firstMerchantId,
      secondMerchantId,
    ]);

    expect(rewardsByMerchant).toEqual(
      new Map([
        [firstMerchantId, { name: 'Café', stampCost: 5 }],
        [secondMerchantId, { name: 'Chipa', stampCost: 8 }],
      ]),
    );

    const dialect = new PgDialect({ casing: 'snake_case' });
    expect(select).toHaveBeenCalledWith({
      merchantId: rewards.merchantId,
      name: rewards.name,
      stampCost: rewards.stampCost,
    });
    expect(from).toHaveBeenCalledWith(rewards);
    expect(innerJoin).toHaveBeenCalledWith(menuItems, expect.anything());
    const joinCondition = innerJoin.mock.calls[0]?.[1];
    const filterCondition = where.mock.calls[0]?.[0];
    expect(joinCondition).toBeDefined();
    expect(filterCondition).toBeDefined();
    const joinSql = dialect.sqlToQuery(joinCondition as SQL).sql;
    const filterQuery = dialect.sqlToQuery(filterCondition as SQL);
    expect(joinSql).toContain('"menu_items"."merchant_id" = "rewards"."merchant_id"');
    expect(filterQuery.sql).toContain('"rewards"."merchant_id" in ($1, $2)');
    expect(filterQuery.sql).toContain('"rewards"."active" = $3');
    expect(filterQuery.sql).toContain('"menu_items"."archived_at" is null');
    expect(filterQuery.params).toEqual([firstMerchantId, secondMerchantId, true]);

    const orderExpressions = orderBy.mock.calls[0];
    expect(orderExpressions).toHaveLength(3);
    expect(orderExpressions?.map((expression) => dialect.sqlToQuery(expression).sql)).toEqual([
      '"rewards"."stamp_cost" asc',
      '"rewards"."created_at" asc',
      '"rewards"."id" asc',
    ]);
  });

  it('rn26 sin comercios no consulta recompensas', async () => {
    const { db, select } = mockDb([]);

    await expect(loadFeaturedRewardsByMerchant(db, [])).resolves.toEqual(new Map());
    expect(select).not.toHaveBeenCalled();
  });
});
