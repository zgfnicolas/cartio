import type { AssistantToolExecution } from './assistant-tools.ts';
import {
  assistantModelAnswerSchema,
  type AssistantModelAnswer,
} from './assistant-answer.schema.ts';

// RN-31 (#276, #332): la ronda del plan que ejecuta el servidor cuenta como la primera del bucle.
export const MAX_TOOL_ROUNDS = 5;
export const MAX_TOOL_CALLS = 8;
export const MAX_LOOP_TOKENS = 12_000;
export const MAX_CALLS_PER_ROUND = 2;
export const MAX_ARGUMENT_BYTES = 4_096;
export const MAX_TOOL_RESULT_BYTES = 6_144;
export const MAX_CONTEXT_BYTES = 32_768;
export const TOOL_COMPLETION_TOKENS = 400;
export const PLAN_COMPLETION_TOKENS = 500;
export const FINAL_COMPLETION_TOKENS = 800;
export const REPAIR_COMPLETION_TOKENS = 600;
// gpt-oss razona dentro de max_completion_tokens: con esfuerzo bajo le sobra para escribir el JSON.
export const REASONING_EFFORT = 'low';
export const PROVIDER_TIMEOUT_MS = 8_000;
export const MIN_FALLBACK_BUDGET_MS = 500;

export function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export function fitsContext(context: unknown): boolean {
  const serialized = JSON.stringify(context);
  return serialized !== undefined && byteLength(serialized) <= MAX_CONTEXT_BYTES;
}

export function parseToolArguments(raw: string): { ok: true; value: unknown } | { ok: false } {
  if (byteLength(raw) > MAX_ARGUMENT_BYTES) return { ok: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    return { ok: true, value: parsed };
  } catch {
    return { ok: false };
  }
}

export function serializeToolResult(execution: AssistantToolExecution): string {
  return JSON.stringify(execution.ok ? execution : { error: execution.error });
}

export function createErrorToolResult(
  error: Extract<AssistantToolExecution, { ok: false }>['error'],
): AssistantToolExecution {
  return { ok: false, error };
}

export function parseAnswer(content: string | null): AssistantModelAnswer | undefined {
  if (content === null || byteLength(content) > MAX_TOOL_RESULT_BYTES) return undefined;
  try {
    const input: unknown = JSON.parse(content);
    const result = assistantModelAnswerSchema.safeParse(input);
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}
