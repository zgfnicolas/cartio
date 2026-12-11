import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Copia el WebAssembly de zxing-wasm a `public/` para servirlo desde `'self'` (ADR 0013).
const require = createRequire(import.meta.url);
// Resuelve `zxing-wasm` desde la dependencia declarada `barcode-detector` (sin dependencia fantasma).
const detectorRequire = createRequire(require.resolve('barcode-detector/ponyfill'));
const source = detectorRequire.resolve('zxing-wasm/reader/zxing_reader.wasm');

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const targetDir = join(webRoot, 'public');
const target = join(targetDir, 'zxing_reader.wasm');

mkdirSync(targetDir, { recursive: true });
copyFileSync(source, target);
