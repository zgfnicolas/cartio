import { describe, expect, it, vi } from 'vitest';
import type { StampProgramRepository } from './stamps-program.repository.ts';
import { StampProgramNotFoundError, createStampProgramService } from './stamps-program.service.ts';

const now = new Date('2026-12-06T15:00:00.000Z');
const userId = '0b8f9d1e-2c3a-4b5d-8e6f-7a8b9c0d1e2f';
const merchantId = '6f1d9c8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f';

function setup() {
  const repository = {
    findProgram: vi.fn<StampProgramRepository['findProgram']>().mockResolvedValue(undefined),
    upsertOwnedProgram: vi
      .fn<StampProgramRepository['upsertOwnedProgram']>()
      .mockResolvedValue({ expirationDays: 30, updatedAt: now }),
  };
  return { repository, service: createStampProgramService({ repository, now: () => now }) };
}

describe('servicio del programa de sellos', () => {
  it('rn06 sin programa guardado devuelve el plazo por defecto de 180 días', async () => {
    const { service, repository } = setup();
    await expect(service.getProgram(merchantId)).resolves.toEqual({
      expirationDays: 180,
      updatedAt: null,
    });
    expect(repository.findProgram).toHaveBeenCalledWith(merchantId);
  });

  it('rn06 devuelve el plazo guardado', async () => {
    const { service, repository } = setup();
    repository.findProgram.mockResolvedValue({ expirationDays: 90, updatedAt: now });
    await expect(service.getProgram(merchantId)).resolves.toEqual({
      expirationDays: 90,
      updatedAt: now.toISOString(),
    });
  });

  it('rn06 guarda el plazo nuevo con el reloj inyectado', async () => {
    const { service, repository } = setup();
    await expect(service.updateProgram(userId, merchantId, 30)).resolves.toEqual({
      expirationDays: 30,
      updatedAt: now.toISOString(),
    });
    expect(repository.upsertOwnedProgram).toHaveBeenCalledWith(userId, merchantId, 30, now);
  });

  it('rn22 y rn24 rechaza con not found si ya no es dueño vigente de un comercio activo', async () => {
    const { service, repository } = setup();
    repository.upsertOwnedProgram.mockResolvedValue(undefined);
    await expect(service.updateProgram(userId, merchantId, 30)).rejects.toBeInstanceOf(
      StampProgramNotFoundError,
    );
  });
});
