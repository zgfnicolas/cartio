import { expect, it, vi } from 'vitest';
import type { RewardRepository } from './redemptions-rewards.repository.ts';
import {
  createRewardService,
  InvalidRewardNameError,
  RewardMerchantNotFoundError,
  RewardMenuItemNotFoundError,
  RewardNotFoundError,
} from './redemptions-rewards.service.ts';

const owner = { userId: 'owner', merchantId: 'merchant' };
const input = { menuItemId: 'item', stampCost: 10 };

function setup() {
  const reward = {
    id: 'reward',
    merchantId: owner.merchantId,
    ...input,
    name: 'Café',
    description: null,
    active: true,
  };
  const rewards = {
    lockMenuItem: vi.fn<RewardRepository['lockMenuItem']>().mockResolvedValue({ name: 'Café' }),
    create: vi.fn<RewardRepository['create']>().mockResolvedValue(reward),
    update: vi.fn<RewardRepository['update']>().mockResolvedValue(reward),
  };
  const lockVerifiedOwner = vi.fn().mockResolvedValue(true);
  return {
    reward,
    rewards,
    lockVerifiedOwner,
    service: createRewardService((run) => run({ lockVerifiedOwner, rewards })),
  };
}

it('rn26 usa un nombre válido del producto y rechaza un nombre por defecto demasiado corto', async () => {
  const { service, rewards, reward } = setup();
  await expect(service.create(owner, input)).resolves.toEqual(reward);
  expect(rewards.create).toHaveBeenCalledWith({
    ...input,
    merchantId: owner.merchantId,
    name: 'Café',
    description: null,
  });
  rewards.lockMenuItem.mockResolvedValue({ name: 'X' });
  await expect(service.create(owner, input)).rejects.toThrow(InvalidRewardNameError);
  rewards.lockMenuItem.mockResolvedValue(undefined);
  await expect(service.create(owner, input)).rejects.toThrow(RewardMenuItemNotFoundError);
  expect(rewards.create).toHaveBeenCalledTimes(1);
});

it('rn26 edita y desactiva solo una recompensa del comercio', async () => {
  const { service, rewards } = setup();
  await service.update(owner, 'reward', { stampCost: 15 });
  await service.deactivate(owner, 'reward');
  expect(rewards.update).toHaveBeenNthCalledWith(1, 'merchant', 'reward', { stampCost: 15 });
  expect(rewards.update).toHaveBeenNthCalledWith(2, 'merchant', 'reward', { active: false });
  rewards.update.mockResolvedValue(undefined);
  await expect(service.update(owner, 'foreign', { stampCost: 15 })).rejects.toThrow(
    RewardNotFoundError,
  );
  await expect(service.deactivate(owner, 'foreign')).rejects.toThrow(RewardNotFoundError);
});

it('rn22 y rn24 vuelve a comprobar el permiso antes de escribir en las tres operaciones', async () => {
  const { service, rewards, lockVerifiedOwner } = setup();
  lockVerifiedOwner.mockResolvedValue(false);
  await expect(service.create(owner, input)).rejects.toThrow(RewardMerchantNotFoundError);
  await expect(service.update(owner, 'reward', { stampCost: 15 })).rejects.toThrow(
    RewardMerchantNotFoundError,
  );
  await expect(service.deactivate(owner, 'reward')).rejects.toThrow(RewardMerchantNotFoundError);
  expect(lockVerifiedOwner).toHaveBeenCalledTimes(3);
  expect(rewards.lockMenuItem).not.toHaveBeenCalled();
  expect(rewards.create).not.toHaveBeenCalled();
  expect(rewards.update).not.toHaveBeenCalled();
});
