import {
  rewardNameSchema,
  type CreateRewardRequest,
  type UpdateRewardRequest,
} from '@cartio/shared';
import type { RewardRepository } from './redemptions-rewards.repository.ts';

export class RewardMerchantNotFoundError extends Error {}
export class RewardMenuItemNotFoundError extends Error {}
export class RewardNotFoundError extends Error {}
export class InvalidRewardNameError extends Error {}

export type RewardOwner = { userId: string; merchantId: string };

type RewardTransaction = {
  lockVerifiedOwner: (owner: RewardOwner) => Promise<boolean>;
  rewards: RewardRepository;
};

export function createRewardService(
  transaction: <T>(run: (context: RewardTransaction) => Promise<T>) => Promise<T>,
  listForOwner: RewardRepository['listForOwner'],
) {
  function asOwner<T>(owner: RewardOwner, run: (rewards: RewardRepository) => Promise<T>) {
    return transaction(async ({ lockVerifiedOwner, rewards }) => {
      // RN-22 y RN-24: el permiso debe seguir vigente hasta confirmar la escritura.
      if (!(await lockVerifiedOwner(owner))) throw new RewardMerchantNotFoundError();
      return run(rewards);
    });
  }

  return {
    async list(owner: RewardOwner) {
      const rewards = await listForOwner(owner);
      if (!rewards) throw new RewardMerchantNotFoundError();
      return rewards;
    },
    create(owner: RewardOwner, input: CreateRewardRequest) {
      return asOwner(owner, async (rewards) => {
        // RN-26: el archivado usa un bloqueo incompatible sobre el mismo producto.
        const item = await rewards.lockMenuItem(owner.merchantId, input.menuItemId);
        if (!item) throw new RewardMenuItemNotFoundError();
        const name = rewardNameSchema.safeParse(input.name ?? item.name);
        if (!name.success) throw new InvalidRewardNameError();
        return rewards.create({
          merchantId: owner.merchantId,
          menuItemId: input.menuItemId,
          name: name.data,
          description: input.description ?? null,
          stampCost: input.stampCost,
          active: input.active ?? true,
        });
      });
    },
    update(owner: RewardOwner, rewardId: string, input: UpdateRewardRequest) {
      return asOwner(owner, async (rewards) => {
        if (input.active) {
          const menuItemId = await rewards.findMenuItemId(owner.merchantId, rewardId);
          if (!menuItemId) throw new RewardNotFoundError();
          // RN-26: bloqueamos el producto antes de modificar la recompensa, igual que al archivar.
          if (!(await rewards.lockMenuItem(owner.merchantId, menuItemId))) {
            throw new RewardMenuItemNotFoundError();
          }
        }
        // RN-07 y RN-26: cada canje conserva su costo y su estado.
        const updated = await rewards.update(owner.merchantId, rewardId, input);
        if (!updated) throw new RewardNotFoundError();
        return updated;
      });
    },
    deactivate(owner: RewardOwner, rewardId: string) {
      return asOwner(owner, async (rewards) => {
        const updated = await rewards.update(owner.merchantId, rewardId, { active: false });
        if (!updated) throw new RewardNotFoundError();
      });
    },
  };
}

export type RewardService = ReturnType<typeof createRewardService>;
