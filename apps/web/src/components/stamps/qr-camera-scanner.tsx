'use client';

import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill';
import { useEffect, useRef } from 'react';

export type CameraErrorReason = 'unsupported' | 'denied' | 'unavailable';

export type QrDetector = {
  detect(source: HTMLVideoElement): Promise<readonly { rawValue: string }[]>;
};

export type QrCameraScannerProps = {
  onDetect: (rawValue: string) => void;
  onCameraError: (reason: CameraErrorReason) => void;
  /** Solo para tests: permite inyectar un detector simulado. */
  createDetector?: () => Promise<QrDetector>;
};

const SCAN_INTERVAL_MS = 250;

let wasmPrepared = false;

async function createDefaultDetector(): Promise<QrDetector> {
  if (!wasmPrepared) {
    // ADR 0013: sirve `zxing_reader.wasm` desde `'self'` (`/zxing_reader.wasm`), nunca desde CDN.
    await prepareZXingModule({
      overrides: {
        locateFile: (path: string) => `/${path}`,
      },
      fireImmediately: true,
    });
    wasmPrepared = true;
  }
  return new BarcodeDetector({ formats: ['qr_code'] });
}

function stopStream(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function QrCameraScanner({
  onDetect,
  onCameraError,
  createDetector = createDefaultDetector,
}: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onDetectRef = useRef(onDetect);
  const onCameraErrorRef = useRef(onCameraError);
  const createDetectorRef = useRef(createDetector);

  useEffect(() => {
    onDetectRef.current = onDetect;
    onCameraErrorRef.current = onCameraError;
    createDetectorRef.current = createDetector;
  });

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let scanTimer: ReturnType<typeof setInterval> | null = null;
    let scanning = false;

    const cleanup = () => {
      active = false;
      if (scanTimer !== null) {
        clearInterval(scanTimer);
        scanTimer = null;
      }
      stopStream(stream);
      stream = null;
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    async function start() {
      const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
      if (!mediaDevices?.getUserMedia) {
        onCameraErrorRef.current('unsupported');
        return;
      }

      try {
        stream = await mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch (error) {
        if (!active) return;
        const name =
          typeof error === 'object' &&
          error !== null &&
          'name' in error &&
          typeof error.name === 'string'
            ? error.name
            : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          onCameraErrorRef.current('denied');
        } else {
          onCameraErrorRef.current('unavailable');
        }
        return;
      }

      // Si el componente se desmontó mientras se esperaba el permiso, libera los tracks de inmediato.
      if (!active) {
        stopStream(stream);
        stream = null;
        return;
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }

      let detector: QrDetector;
      try {
        detector = await createDetectorRef.current();
      } catch {
        if (active) {
          cleanup();
          onCameraErrorRef.current('unavailable');
        }
        return;
      }

      if (!active) {
        cleanup();
        return;
      }

      scanTimer = setInterval(() => {
        if (!active || scanning || !videoRef.current) return;
        scanning = true;
        void detector
          .detect(videoRef.current)
          .then((barcodes) => {
            if (!active) return;
            const first = barcodes.find((item) => item.rawValue.trim().length > 0);
            if (first) {
              cleanup();
              onDetectRef.current(first.rawValue);
            }
          })
          .catch(() => undefined)
          .finally(() => {
            scanning = false;
          });
      }, SCAN_INTERVAL_MS);
    }

    void start();
    return cleanup;
  }, []);

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-md border-3 border-ink bg-ink shadow-lg">
      <video
        ref={videoRef}
        playsInline
        muted
        aria-label="Visor de cámara para escanear el QR del comercio"
        className="size-full object-cover"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-10 rounded-md border-3 border-paper"
      />
    </div>
  );
}

export default QrCameraScanner;
