import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES } from '../../lib/storage/storage.ts';
import { generateSeed } from './generate.ts';
import { ASSETS_DIRECTORY, contentTypeOf, uploadSeedImages, type ImageUploader } from './images.ts';

const image = (path: string, asset: string) => ({ path, asset });

function fakeUploader(failTimes = 0) {
  const calls: { path: string; size: number; contentType: string }[] = [];
  let failures = failTimes;
  const uploader: ImageUploader = {
    upload(path, bytes, contentType) {
      if (failures > 0) {
        failures -= 1;
        return Promise.reject(new Error('red caída'));
      }
      calls.push({ path, size: bytes.byteLength, contentType });
      return Promise.resolve();
    },
  };
  return { uploader, calls };
}

const noSleep = (waits: number[]) => (ms: number) => {
  waits.push(ms);
  return Promise.resolve();
};

const bytesOf = (size: number) => () => Promise.resolve(new Uint8Array(size));

describe('uploadSeedImages', () => {
  it('sube cada ruta con el tipo según la extensión', async () => {
    const { uploader, calls } = fakeUploader();
    const result = await uploadSeedImages(
      [
        image('a/1.webp', 'menu/x.webp'),
        image('b/2.webp', 'menu/x.webp'),
        image('c/3.png', 'logos/y.png'),
      ],
      { uploader, readAsset: bytesOf(10) },
    );
    expect(result).toEqual({ uploaded: 3, bytes: 30 });
    expect(calls.map((call) => call.contentType).sort()).toEqual([
      'image/png',
      'image/webp',
      'image/webp',
    ]);
  });

  it('no sube nada si falta un archivo', async () => {
    const { uploader, calls } = fakeUploader();
    const missing = Object.assign(new Error('x'), { code: 'ENOENT' });
    await expect(
      uploadSeedImages([image('a/1.webp', 'menu/x.webp'), image('b/2.webp', 'menu/falta.webp')], {
        uploader,
        readAsset: (asset) => {
          if (asset.includes('falta')) return Promise.reject(missing);
          return Promise.resolve(new Uint8Array(1));
        },
      }),
    ).rejects.toThrow(/menu\/falta\.webp: no existe/);
    expect(calls).toHaveLength(0);
  });

  it('rn17 rechaza una imagen de más de 2 MB antes de subir', async () => {
    const { uploader, calls } = fakeUploader();
    await expect(
      uploadSeedImages([image('a/1.webp', 'menu/x.webp')], {
        uploader,
        readAsset: bytesOf(3 * 1024 * 1024),
      }),
    ).rejects.toThrow(/pesa/);
    expect(calls).toHaveLength(0);
  });

  it('reintenta ante un fallo pasajero y falla si persiste', async () => {
    const waits: number[] = [];
    const flaky = fakeUploader(2);
    await expect(
      uploadSeedImages([image('a/1.webp', 'menu/x.webp')], {
        uploader: flaky.uploader,
        readAsset: bytesOf(1),
        retries: 2,
        sleep: noSleep(waits),
      }),
    ).resolves.toEqual({ uploaded: 1, bytes: 1 });
    expect(waits).toEqual([1000, 2000]); // espera creciente entre intentos

    const broken = fakeUploader(10);
    await expect(
      uploadSeedImages([image('a/1.webp', 'menu/x.webp')], {
        uploader: broken.uploader,
        readAsset: bytesOf(1),
        retries: 1,
        sleep: noSleep([]),
      }),
    ).rejects.toThrow('red caída');
  });

  it('por defecto reintenta 5 veces y falla a la sexta', async () => {
    const waits: number[] = [];
    const flaky = fakeUploader(5);
    await expect(
      uploadSeedImages([image('a/1.webp', 'menu/x.webp')], {
        uploader: flaky.uploader,
        readAsset: bytesOf(1),
        sleep: noSleep(waits),
      }),
    ).resolves.toEqual({ uploaded: 1, bytes: 1 });
    expect(waits).toEqual([1000, 2000, 3000, 4000, 5000]);

    const broken = fakeUploader(6);
    await expect(
      uploadSeedImages([image('a/1.webp', 'menu/x.webp')], {
        uploader: broken.uploader,
        readAsset: bytesOf(1),
        sleep: noSleep([]),
      }),
    ).rejects.toThrow('red caída');
  });

  it('por defecto sube de a 2 como máximo a la vez', async () => {
    let active = 0;
    let peak = 0;
    const uploader: ImageUploader = {
      async upload() {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise<void>((done) => setTimeout(done, 1));
        active -= 1;
      },
    };
    const images = Array.from({ length: 10 }, (_, index) =>
      image(`reviews/${index}.webp`, 'menu/a.webp'),
    );
    await uploadSeedImages(images, { uploader, readAsset: bytesOf(1) });
    expect(peak).toBe(2);
  });

  it('con concurrencia mayor que 1 sube cada ruta una sola vez', async () => {
    const { uploader, calls } = fakeUploader();
    const images = Array.from({ length: 12 }, (_, index) =>
      image(`reviews/${index}.webp`, index % 2 === 0 ? 'menu/a.webp' : 'menu/b.webp'),
    );
    const result = await uploadSeedImages(images, {
      uploader,
      readAsset: bytesOf(3),
      concurrency: 4,
    });
    expect(result).toEqual({ uploaded: 12, bytes: 36 });
    expect(calls.map((call) => call.path).sort()).toEqual(images.map((i) => i.path).sort());
  });

  it('informa el avance', async () => {
    const { uploader } = fakeUploader();
    const seen: number[] = [];
    await uploadSeedImages([image('a/1.webp', 'm/x.webp'), image('b/2.webp', 'm/x.webp')], {
      uploader,
      readAsset: bytesOf(1),
      concurrency: 1,
      onProgress: (done) => seen.push(done),
    });
    expect(seen).toEqual([1, 2]);
  });
});

describe('contentTypeOf', () => {
  it('rechaza extensiones que RN-17 no admite', () => {
    expect(contentTypeOf('a.jpg')).toBe('image/jpeg');
    expect(() => contentTypeOf('a.gif')).toThrow(/no admitida/);
  });
});

describe('imágenes del seed', () => {
  it('todos los assets que pide el generador tienen extensión admitida', () => {
    const data = generateSeed({
      now: new Date('2026-12-13T15:00:00Z'),
      passwordHashes: { demo: 'a', admin: 'b' },
    });
    for (const { asset } of data.images) expect(() => contentTypeOf(asset)).not.toThrow();
  });

  it('rn17 cada imagen del seed existe, pesa lo permitido y las fotos tienen su crédito', () => {
    const data = generateSeed({
      now: new Date('2026-12-13T15:00:00Z'),
      passwordHashes: { demo: 'a', admin: 'b' },
    });
    const credits = readFileSync(`${ASSETS_DIRECTORY}CREDITS.md`, 'utf8');
    const assets = new Set(data.images.map((image) => image.asset));
    expect(assets.size).toBeGreaterThan(100);
    for (const asset of assets) {
      const { size } = statSync(`${ASSETS_DIRECTORY}${asset}`);
      expect(size, asset).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
      // Las fotos de Unsplash (covers/ y menu/) citan a su autor; logos y avatares, su sección.
      if (asset.startsWith('covers/') || asset.startsWith('menu/')) {
        expect(credits, asset).toContain(`\`${asset}\``);
      }
    }
  });
});
