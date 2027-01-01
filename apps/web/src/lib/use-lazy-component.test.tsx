import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useLazyComponent } from './use-lazy-component';

const Loaded = () => null;

describe('useLazyComponent', () => {
  it('no baja nada hasta que se lo habilita', async () => {
    const load = vi.fn(() => Promise.resolve(Loaded));
    const { result, rerender } = renderHook(({ enabled }) => useLazyComponent(load, enabled), {
      initialProps: { enabled: false },
    });
    expect(load).not.toHaveBeenCalled();

    rerender({ enabled: true });

    await waitFor(() => expect(result.current.Component).toBe(Loaded));
  });

  it('si la descarga falla lo informa y al reintentar lo trae', async () => {
    const load = vi
      .fn<() => Promise<typeof Loaded>>()
      .mockRejectedValueOnce(new Error('ChunkLoadError'))
      .mockResolvedValue(Loaded);
    const { result } = renderHook(() => useLazyComponent(load));
    await waitFor(() => expect(result.current.failed).toBe(true));

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.Component).toBe(Loaded));
    expect(result.current.failed).toBe(false);
  });
});
