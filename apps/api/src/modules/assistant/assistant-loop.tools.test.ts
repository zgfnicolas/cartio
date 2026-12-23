import { generateText, isStepCount } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it, vi } from 'vitest';
import { createAssistantDeadline } from './assistant-loop.deadline.ts';
import { createLoopTools, type LoopToolState } from './assistant-loop.tools.ts';
import {
  searchDishesToolInputSchema,
  type AssistantToolExecution,
  type AssistantToolExecutor,
} from './assistant-tools.ts';

const usage = {
  inputTokens: { total: 3, noCache: 3, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 2, text: 2, reasoning: undefined },
};

function toolCalls(calls: Array<{ name: string; input: string }>) {
  return {
    content: calls.map((call, index) => ({
      type: 'tool-call' as const,
      toolCallId: `call-${index}`,
      toolName: call.name,
      input: call.input,
    })),
    finishReason: { unified: 'tool-calls' as const, raw: 'tool_calls' },
    usage,
    warnings: [],
  };
}

const done = {
  content: [{ type: 'text' as const, text: 'listo' }],
  finishReason: { unified: 'stop' as const, raw: 'stop' },
  usage,
  warnings: [],
};

const menuResult = (distanceMeters?: number): AssistantToolExecution => ({
  ok: true,
  tool: 'search_dishes',
  result: {
    results: [
      {
        menuItemId: 'a',
        merchantId: 'm',
        merchantSlug: 'm',
        merchantName: 'M',
        name: 'Milanesa',
        description: null,
        priceCents: 1000,
        averageScore: null,
        reviewCount: 0,
        isNew: false,
        adjustedScore: 0,
        similarity: 1,
        ...(distanceMeters === undefined ? {} : { distanceMeters }),
      },
    ],
  },
});

async function run(options: {
  steps: Array<ReturnType<typeof toolCalls> | typeof done>;
  execute?: (name: string, args: unknown) => Promise<AssistantToolExecution>;
  location?: { latitude: number; longitude: number };
}) {
  const execute = vi.fn(options.execute ?? (() => Promise.resolve(menuResult(120))));
  const state: LoopToolState = {
    rounds: 0,
    toolCalls: 0,
    toolResults: [],
    toolsUsed: [],
    toolFailures: false,
  };
  const progress: Array<[string, unknown]> = [];
  const deadline = createAssistantDeadline(undefined, () => Date.now(), 20_000);
  const loop = createLoopTools({
    executor: { execute } as unknown as AssistantToolExecutor,
    input: { question: 'x', ...(options.location ? { location: options.location } : {}) },
    deadline,
    state,
    onProgress: (phase, detail) => {
      progress.push([phase, detail]);
    },
  });
  const model = new MockLanguageModelV4({ doGenerate: options.steps });
  await generateText({
    model,
    prompt: 'hola',
    tools: loop.tools,
    stopWhen: isStepCount(5),
    toolCallConcurrency: 1,
    prepareStep: async () => {
      await loop.beginStep();
      return undefined;
    },
    repairToolCall: (failure) => loop.recordInvalidCall(failure),
  });
  await loop.endRound();
  deadline.dispose();
  return { state, progress, execute, loop, model };
}

const search = (input: object) => ({ name: 'search_dishes', input: JSON.stringify(input) });

describe('createLoopTools', () => {
  it('ejecuta la herramienta, registra el resultado y avisa el progreso con su nombre', async () => {
    const { state, progress, execute } = await run({
      steps: [toolCalls([search({ query: 'milanesa' })]), done],
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(state.rounds).toBe(1);
    expect(state.toolCalls).toBe(1);
    expect(state.toolsUsed).toEqual(['search_dishes']);
    expect(state.toolResults).toHaveLength(1);
    expect(progress).toEqual([['searching', { tool: 'search_dishes' }]]);
  });

  it('rnf09 el modelo no ve distanceMeters si la búsqueda no es por cercanía, pero el servidor sí', async () => {
    const { state, loop } = await run({
      steps: [toolCalls([search({ query: 'milanesa' })]), done],
    });
    const stored = state.toolResults[0];
    expect(
      stored?.ok && stored.tool === 'search_dishes' && stored.result.results[0]?.distanceMeters,
    ).toBe(120);
    expect(JSON.stringify(loop.modelResults)).not.toContain('distanceMeters');
  });

  it('rnf09 con near, orden por distancia o placeSlug el modelo sí ve la distancia', async () => {
    const near = await run({
      steps: [toolCalls([search({ query: 'milanesa', near: true })]), done],
      location: { latitude: -34.6, longitude: -58.4 },
    });
    expect(JSON.stringify(near.loop.modelResults)).toContain('distanceMeters');
    const sorted = await run({
      steps: [
        toolCalls([search({ query: 'milanesa', sort: [{ by: 'distance', direction: 'asc' }] })]),
        done,
      ],
      location: { latitude: -34.6, longitude: -58.4 },
    });
    expect(JSON.stringify(sorted.loop.modelResults)).toContain('distanceMeters');
    const byPlace = await run({
      steps: [toolCalls([search({ query: 'milanesa', placeSlug: 'costanera' })]), done],
      location: { latitude: -34.6, longitude: -58.4 },
    });
    expect(JSON.stringify(byPlace.loop.modelResults)).toContain('distanceMeters');

    // sort[1] por distancia con sort[0] por puntaje y near=false no expone distanceMeters al modelo (RNF-09).
    const secondarySort = await run({
      steps: [
        toolCalls([
          search({
            query: 'milanesa',
            sort: [
              { by: 'score', direction: 'desc' },
              { by: 'distance', direction: 'asc' },
            ],
          }),
        ]),
        done,
      ],
      location: { latitude: -34.6, longitude: -58.4 },
    });
    expect(JSON.stringify(secondarySort.loop.modelResults)).not.toContain('distanceMeters');
  });

  it('un null en un campo opcional cuenta como ausente', async () => {
    const { execute } = await run({
      steps: [toolCalls([search({ query: 'milanesa', maxPriceCents: null })]), done],
    });
    expect(execute.mock.calls[0]?.[1]).toEqual({ query: 'milanesa' });
  });

  it('rn30 un sort que llega como objeto se ejecuta como arreglo de uno (#360)', async () => {
    const { execute } = await run({
      steps: [
        toolCalls([search({ query: 'pizza', sort: { by: 'score', direction: 'desc' } })]),
        done,
      ],
    });
    expect(execute.mock.calls[0]?.[1]).toEqual({
      query: 'pizza',
      sort: [{ by: 'score', direction: 'desc' }],
    });
  });

  it('rn31 solo se ejecutan dos llamadas por ronda: la tercera es tool_limit y no cuenta', async () => {
    const { state, execute, progress } = await run({
      steps: [
        toolCalls([search({ query: 'uno' }), search({ query: 'dos' }), search({ query: 'tres' })]),
        done,
      ],
    });
    expect(execute).toHaveBeenCalledTimes(2);
    expect(state.toolCalls).toBe(2);
    expect(state.toolResults).toHaveLength(3);
    expect(state.toolResults[2]).toEqual({ ok: false, error: 'tool_limit' });
    expect(progress).toHaveLength(2);
  });

  it('rn31 el tope total es de ocho llamadas', async () => {
    const round = toolCalls([search({ query: 'uno' }), search({ query: 'dos' })]);
    const { state, execute } = await run({ steps: [round, round, round, round, done] });
    expect(execute).toHaveBeenCalledTimes(8);
    expect(state.toolCalls).toBe(8);
    expect(state.rounds).toBe(4);
  });

  it('un invalid_arguments del ejecutor queda registrado sin marcar toolFailures', async () => {
    const { state, execute } = await run({
      steps: [toolCalls([search({ query: 'x' })]), done],
      execute: (name, args) => {
        void name;
        void args;
        return Promise.resolve({ ok: false, error: 'invalid_arguments' });
      },
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(state.toolResults).toEqual([{ ok: false, error: 'invalid_arguments' }]);
    expect(state.toolFailures).toBe(false);
  });

  it('rn30 un sort string no se envuelve y el esquema Zod del ejecutor lo rechaza (#360)', async () => {
    const { state, execute } = await run({
      steps: [toolCalls([search({ query: 'pizza', sort: 'score' })]), done],
      execute: (name, args) => {
        void name;
        return Promise.resolve(
          searchDishesToolInputSchema.safeParse(args).success
            ? menuResult(120)
            : { ok: false, error: 'invalid_arguments' },
        );
      },
    });
    expect(execute.mock.calls[0]?.[1]).toEqual({ query: 'pizza', sort: 'score' });
    expect(state.toolResults).toEqual([{ ok: false, error: 'invalid_arguments' }]);
  });

  it('argumentos demasiado largos no llegan al ejecutor', async () => {
    const { state, execute } = await run({
      steps: [toolCalls([search({ query: 'a'.repeat(5_000) })]), done],
    });
    expect(execute).not.toHaveBeenCalled();
    expect(state.toolResults).toEqual([{ ok: false, error: 'invalid_arguments' }]);
  });

  it('una herramienta desconocida se registra como unknown_tool y no llega al cliente por nombre', async () => {
    const { state, progress, execute } = await run({
      steps: [toolCalls([{ name: 'hackear_todo', input: '{}' }]), done],
    });
    expect(execute).not.toHaveBeenCalled();
    expect(state.toolResults).toEqual([{ ok: false, error: 'unknown_tool' }]);
    expect(state.toolsUsed).toEqual([]);
    expect(progress).toEqual([['searching', undefined]]);
    expect(state.rounds).toBe(1);
  });

  it('un JSON roto en una herramienta conocida se registra como invalid_arguments', async () => {
    const { state, execute } = await run({
      steps: [toolCalls([{ name: 'search_dishes', input: '{"query": ' }]), done],
    });
    expect(execute).not.toHaveBeenCalled();
    expect(state.toolResults).toEqual([{ ok: false, error: 'invalid_arguments' }]);
    expect(state.toolsUsed).toEqual(['search_dishes']);
  });

  it('un resultado demasiado grande se reemplaza por result_too_large', async () => {
    const huge: AssistantToolExecution = {
      ok: true,
      tool: 'search_review_insights',
      result: { results: [{ text: 'x'.repeat(7_000) }] as never },
    };
    const { state, loop } = await run({
      steps: [toolCalls([search({ query: 'milanesa' })]), done],
      execute: () => Promise.resolve(huge),
    });
    expect(state.toolResults).toEqual([{ ok: false, error: 'result_too_large' }]);
    expect(loop.modelResults[0]?.result).toEqual({ error: 'result_too_large' });
  });

  it('tool_unavailable marca toolFailures', async () => {
    const { state } = await run({
      steps: [toolCalls([search({ query: 'milanesa' })]), done],
      execute: () => Promise.resolve({ ok: false, error: 'tool_unavailable' }),
    });
    expect(state.toolFailures).toBe(true);
  });

  it('un resultado que no entra en el contexto se reemplaza por context_limit', async () => {
    const big: AssistantToolExecution = {
      ok: true,
      tool: 'search_review_insights',
      result: { results: [{ text: 'x'.repeat(5_900) }] as never },
    };
    const round = toolCalls([search({ query: 'a' }), search({ query: 'b' })]);
    const { state } = await run({
      steps: [round, round, round, done],
      execute: () => Promise.resolve(big),
    });
    const errors = state.toolResults.map((result) => (result.ok ? 'ok' : result.error));
    expect(errors).toContain('context_limit');
    expect(errors[0]).toBe('ok');
  });
});
