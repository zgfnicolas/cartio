import { access, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env, pipeline } from '@huggingface/transformers';

const model = 'Xenova/multilingual-e5-small';
const cacheDir = resolve(dirname(fileURLToPath(import.meta.url)), '../.cache/huggingface');
const modelDir = resolve(cacheDir, model);
const requiredFiles = [
  'config.json',
  'onnx/model_quantized.onnx',
  'tokenizer.json',
  'tokenizer_config.json',
];

env.cacheDir = cacheDir;

async function hasCachedModel() {
  try {
    await Promise.all(
      requiredFiles.map(async (file) => {
        const path = resolve(modelDir, file);
        await access(path);
        const metadata = await stat(path);
        if (!metadata.isFile() || metadata.size === 0) throw new Error('Archivo incompleto');
      }),
    );
    return true;
  } catch {
    return false;
  }
}

if (await hasCachedModel()) {
  console.info(`Modelo de embeddings ya presente en la caché del build (${model}, q8).`);
} else {
  try {
    const extractor = await pipeline('feature-extraction', model, {
      dtype: 'q8',
      local_files_only: false,
    });
    await extractor.dispose();
    console.info(`Modelo de embeddings listo en la caché del build (${model}, q8).`);
  } catch (error) {
    console.error('No se pudo descargar y cargar el modelo de embeddings durante el build.');
    throw error;
  }
}
