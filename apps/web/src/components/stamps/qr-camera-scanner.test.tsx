import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { QrCameraScanner } from './qr-camera-scanner';

type PrepareZXingArg = {
  fireImmediately?: boolean;
  overrides?: { locateFile?: (path: string) => string };
};

const prepareZXingModuleMock = vi
  .fn<(options?: PrepareZXingArg) => Promise<Record<string, never>>>()
  .mockResolvedValue({});
const defaultDetectMock = vi.fn().mockResolvedValue([]);

vi.mock('barcode-detector/ponyfill', () => ({
  prepareZXingModule: (options?: PrepareZXingArg) => prepareZXingModuleMock(options),
  BarcodeDetector: class MockBarcodeDetector {
    detect = defaultDetectMock;
  },
}));

const originalMediaDevices = navigator.mediaDevices;

function mockStream() {
  const stop = vi.fn();
  const track = { stop } as unknown as MediaStreamTrack;
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  return { stream, stop };
}

function setMediaDevices(value: MediaDevices | undefined) {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value,
  });
}

afterEach(() => {
  vi.useRealTimers();
  setMediaDevices(originalMediaDevices);
  prepareZXingModuleMock.mockReset().mockResolvedValue({});
  defaultDetectMock.mockReset().mockResolvedValue([]);
  vi.restoreAllMocks();
});

describe('QrCameraScanner', () => {
  it('pide cámara trasera, ignora códigos vacíos y errores transitorios, detecta una sola vez y libera la cámara', async () => {
    vi.useFakeTimers();
    const { stream, stop } = mockStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    setMediaDevices({ getUserMedia } as unknown as MediaDevices);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

    const onDetect = vi.fn();
    const onCameraError = vi.fn();
    const detect = vi
      .fn()
      .mockResolvedValueOnce([{ rawValue: '   ' }])
      .mockRejectedValueOnce(new Error('frame ilegible'))
      .mockResolvedValueOnce([{ rawValue: 'qr-del-comercio' }])
      .mockResolvedValue([{ rawValue: 'segundo-qr' }]);

    const { container } = render(
      <QrCameraScanner
        onDetect={onDetect}
        onCameraError={onCameraError}
        createDetector={() => Promise.resolve({ detect })}
      />,
    );

    const video = container.querySelector('video');
    expect(video).not.toBeNull();

    // Avanza 3 ticks de 250 ms: espacios → error transitorio → código válido.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(750);
    });
    // Un tick extra no debe volver a disparar onDetect.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    expect(onDetect).toHaveBeenCalledTimes(1);
    expect(onDetect).toHaveBeenCalledWith('qr-del-comercio');
    expect(stop).toHaveBeenCalledTimes(1);
    expect(video?.srcObject).toBeNull();
    expect(onCameraError).not.toHaveBeenCalled();
  });

  it('evita reentrada de detect() mientras una detección sigue en curso y no llama onDetect si se desmonta antes de resolver', async () => {
    vi.useFakeTimers();
    const { stream, stop } = mockStream();
    setMediaDevices({
      getUserMedia: vi.fn().mockResolvedValue(stream),
    } as unknown as MediaDevices);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

    const pendingDetect = Promise.withResolvers<readonly { rawValue: string }[]>();
    const detect = vi.fn(() => pendingDetect.promise);
    const onDetect = vi.fn();

    const { unmount } = render(
      <QrCameraScanner
        onDetect={onDetect}
        onCameraError={vi.fn()}
        createDetector={() => Promise.resolve({ detect })}
      />,
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(750);
    });
    // Aunque pasaron 3 ticks, detect() solo se llamó 1 vez por la guardia de reentrada.
    expect(detect).toHaveBeenCalledTimes(1);

    unmount();
    expect(stop).toHaveBeenCalledTimes(1);

    pendingDetect.resolve([{ rawValue: 'qr-tardio' }]);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onDetect).not.toHaveBeenCalled();
  });

  it('libera la cámara si se desmonta antes de que resuelva getUserMedia o createDetector', async () => {
    // 1) Desmontaje con getUserMedia pendiente.
    const first = mockStream();
    const deferredMedia = Promise.withResolvers<MediaStream>();
    setMediaDevices({
      getUserMedia: vi.fn(() => deferredMedia.promise),
    } as unknown as MediaDevices);

    const mount1 = render(<QrCameraScanner onDetect={vi.fn()} onCameraError={vi.fn()} />);
    mount1.unmount();
    deferredMedia.resolve(first.stream);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(first.stop).toHaveBeenCalledTimes(1);

    // 2) Desmontaje con createDetector pendiente.
    const second = mockStream();
    setMediaDevices({
      getUserMedia: vi.fn().mockResolvedValue(second.stream),
    } as unknown as MediaDevices);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const deferredDetector = Promise.withResolvers<{
      detect: () => Promise<readonly { rawValue: string }[]>;
    }>();

    const mount2 = render(
      <QrCameraScanner
        onDetect={vi.fn()}
        onCameraError={vi.fn()}
        createDetector={() => deferredDetector.promise}
      />,
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    mount2.unmount();
    deferredDetector.resolve({ detect: vi.fn().mockResolvedValue([]) });
    await act(async () => {
      await Promise.resolve();
    });
    expect(second.stop).toHaveBeenCalledTimes(1);
  });

  it('libera la cámara y reporta unavailable si falla createDetector o getUserMedia con NotFoundError', async () => {
    const { stream, stop } = mockStream();
    setMediaDevices({
      getUserMedia: vi.fn().mockResolvedValue(stream),
    } as unknown as MediaDevices);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

    const onDetectorError = vi.fn();
    const { container } = render(
      <QrCameraScanner
        onDetect={vi.fn()}
        onCameraError={onDetectorError}
        createDetector={() => Promise.reject(new Error('wasm corrupto'))}
      />,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onDetectorError).toHaveBeenCalledWith('unavailable');
    expect(stop).toHaveBeenCalledTimes(1);
    expect(container.querySelector('video')?.srcObject).toBeNull();

    setMediaDevices({
      getUserMedia: vi.fn().mockRejectedValue(new DOMException('Sin cámara', 'NotFoundError')),
    } as unknown as MediaDevices);
    const onNotFound = vi.fn();
    render(<QrCameraScanner onDetect={vi.fn()} onCameraError={onNotFound} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onNotFound).toHaveBeenCalledWith('unavailable');
  });

  it('informa permiso denegado y falta de soporte', async () => {
    const denied = new DOMException('Permiso denegado', 'NotAllowedError');
    setMediaDevices({
      getUserMedia: vi.fn().mockRejectedValue(denied),
    } as unknown as MediaDevices);

    const onCameraError = vi.fn();
    render(<QrCameraScanner onDetect={vi.fn()} onCameraError={onCameraError} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onCameraError).toHaveBeenCalledWith('denied');

    setMediaDevices(undefined);
    const onUnsupported = vi.fn();
    render(<QrCameraScanner onDetect={vi.fn()} onCameraError={onUnsupported} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onUnsupported).toHaveBeenCalledWith('unsupported');
  });

  it('configura prepareZXingModule con locateFile hacia el propio origen (ADR 0013) y pasa axe', async () => {
    const { stream, stop } = mockStream();
    setMediaDevices({
      getUserMedia: vi.fn().mockResolvedValue(stream),
    } as unknown as MediaDevices);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

    const { container, unmount } = render(
      <QrCameraScanner onDetect={vi.fn()} onCameraError={vi.fn()} />,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(prepareZXingModuleMock).toHaveBeenCalledTimes(1);
    const firstCallArg = prepareZXingModuleMock.mock.calls[0]?.[0];
    expect(firstCallArg?.fireImmediately).toBe(true);
    expect(firstCallArg?.overrides?.locateFile?.('zxing_reader.wasm')).toBe('/zxing_reader.wasm');

    await expectNoAxeViolations(container);
    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
