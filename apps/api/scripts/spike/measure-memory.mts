// Prueba técnica de #321: memoria de la API con el modelo de embeddings cargado, con y sin AI SDK.
// No se publica ni entra al build. Uso, desde apps/api:
//   node --experimental-strip-types scripts/spike/measure-memory.mts            (sin AI SDK)
//   node --experimental-strip-types scripts/spike/measure-memory.mts --ai-sdk   (con AI SDK)
// Con --server-libs carga además Express, Drizzle, pg, pino y @cartio/shared antes de medir.
// Mide el RSS actual y el pico (`maxRSS` del proceso) después de cada etapa.
import { passageEmbedder } from '../../src/modules/assistant/assistant-embeddings.ts';

const withAiSdk = process.argv.includes('--ai-sdk');
const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);
const stages: Array<{ stage: string; rssMb: string; peakMb: string; heapMb: string }> = [];

function mark(stage: string) {
  const usage = process.memoryUsage();
  stages.push({
    stage,
    rssMb: mb(usage.rss),
    // `maxRSS` viene en kilobytes.
    peakMb: (process.resourceUsage().maxRSS / 1024).toFixed(1),
    heapMb: mb(usage.heapUsed),
  });
}

mark('proceso listo');

// Lo que el servidor real tiene en el mismo proceso y esta prueba no incluía: Express, Drizzle y pg.
if (process.argv.includes('--server-libs')) {
  await Promise.all([
    import('express'),
    import('drizzle-orm/node-postgres'),
    import('pg'),
    import('pino'),
    import('@cartio/shared'),
  ]);
  mark('express + drizzle + pg + pino + shared importados');
}

await passageEmbedder.preload();
mark('modelo de embeddings cargado');
await passageEmbedder.embedQuery('una milanesa por menos de 15 lucas');
mark('1 embedding');

if (withAiSdk) {
  const [ai, test, groq, cerebras, openrouter, compatible] = await Promise.all([
    import('ai'),
    import('ai/test'),
    import('@ai-sdk/groq'),
    import('@ai-sdk/cerebras'),
    import('@openrouter/ai-sdk-provider'),
    import('@ai-sdk/openai-compatible'),
  ]);
  mark('ai + 4 proveedores importados');

  // Los proveedores se instancian (sin llamar a la red) para cargar sus clientes.
  groq.createGroq({ apiKey: 'x' })('openai/gpt-oss-120b');
  cerebras.createCerebras({ apiKey: 'x' })('gpt-oss-120b');
  openrouter.createOpenRouter({ apiKey: 'x' })('openai/gpt-oss-120b:free');
  compatible.createOpenAICompatible({ name: 'c', apiKey: 'x', baseURL: 'http://localhost:1' })('m');
  mark('proveedores instanciados');

  // Un bucle completo con herramientas contra un modelo simulado, 20 veces, para ver si crece.
  const { z } = await import('zod');
  for (let run = 0; run < 20; run += 1) {
    let calls = 0;
    const model = new test.MockLanguageModelV3({
      doGenerate: async () => {
        calls += 1;
        return calls === 1
          ? {
              content: [
                {
                  type: 'tool-call' as const,
                  toolCallId: `call-${run}`,
                  toolName: 'buscar',
                  input: JSON.stringify({ query: 'milanesa' }),
                },
              ],
              finishReason: { unified: 'tool-calls' as const, raw: undefined },
              usage: {
                inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 20, text: 0, reasoning: 0 },
              },
              warnings: [],
            }
          : {
              content: [{ type: 'text' as const, text: 'listo' }],
              finishReason: { unified: 'stop' as const, raw: undefined },
              usage: {
                inputTokens: { total: 200, noCache: 200, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 5, text: 5, reasoning: 0 },
              },
              warnings: [],
            };
      },
    });
    await ai.generateText({
      model,
      prompt: 'hola',
      tools: {
        buscar: ai.tool({
          description: 'busca',
          inputSchema: z.object({ query: z.string() }),
          execute: async ({ query }) => ({ results: [query] }),
        }),
      },
      stopWhen: ai.isStepCount(4),
      maxRetries: 0,
    });
  }
  mark('20 bucles con herramientas (modelo simulado)');
}

console.log(`\nAI SDK: ${withAiSdk ? 'sí' : 'no'} · Node ${process.version}`);
console.table(stages);
