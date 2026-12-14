import type { UpdateRewardRequest } from '@cartio/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { menuItems, rewards } from '../../db/schema/index.ts';

const fields = {
  id: rewards.id,
  merchantId: rewards.merchantId,
  menuItemId: rewards.menuItemId,
  name: rewards.name,
  description: rewards.description,
  stampCost: rewards.stampCost,
  active: rewards.active,
};

export function createRewardRepository(db: Pick<Db, 'select' | 'insert' | 'update'>) {
  return {
    async list(merchantId: string) {
      return db
        .select(fields)
        .from(rewards)
        .where(eq(rewards.merchantId, merchantId))
        .orderBy(rewards.name, rewards.id);
    },
    async findMenuItemId(merchantId: string, rewardId: string) {
      const [reward] = await db
        .select({ menuItemId: rewards.menuItemId })
        .from(rewards)
        .where(and(eq(rewards.merchantId, merchantId), eq(rewards.id, rewardId)));
      return reward?.menuItemId;
    },
    async lockMenuItem(merchantId: string, menuItemId: string) {
      const [item] = await db
        .select({ name: menuItems.name })
        .from(menuItems)
        .where(
          and(
            eq(menuItems.id, menuItemId),
            eq(menuItems.merchantId, merchantId),
            isNull(menuItems.archivedAt),
          ),
        )
        .for('share');
      return item;
    },
    async create(input: {
      merchantId: string;
      menuItemId: string;
      name: string;
      description: string | null;
      stampCost: number;
      active: boolean;
    }) {
      const [reward] = await db
        .insert(rewards)
        .values({
          merchantId: input.merchantId,
          menuItemId: input.menuItemId,
          name: input.name,
          description: input.description,
          stampCost: input.stampCost,
          active: input.active,
        })
        .returning(fields);
      if (!reward) throw new Error('No se guardó la recompensa');
      return reward;
    },
    async update(merchantId: string, rewardId: string, values: UpdateRewardRequest) {
      const [reward] = await db
        .update(rewards)
        .set({
          name: values.name,
          description: values.description,
          stampCost: values.stampCost,
          active: values.active,
        })
        .where(and(eq(rewards.merchantId, merchantId), eq(rewards.id, rewardId)))
        .returning(fields);
      return reward;
    },
  };
}

export type RewardRepository = ReturnType<typeof createRewardRepository>;
