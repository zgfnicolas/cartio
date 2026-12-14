import { assistantStreamEventSchema, type AssistantStreamEvent } from '@cartio/shared';

import { ApiError } from '@/lib/api/api-error';

type StatusEvent = Extract<AssistantStreamEvent, { event: 'status' }>;
export type AssistantTerminalEvent = Exclude<AssistantStreamEvent, StatusEvent>;

const MAX_STREAM_BYTES = 256 * 1024;
const MAX_FRAME_CHARACTERS = 64 * 1024;

function invalidResponse(): ApiError {
  return new ApiError(502, 'invalid_response');
}

/**
 * Consume the server-validated assistant SSE contract. The stream is bounded and never exposes
 * raw provider text when a frame cannot be parsed or validated.
 */
export async function readAssistantStream(
  response: Response,
  onStatus?: (event: StatusEvent) => void,
  signal?: AbortSignal,
): Promise<AssistantTerminalEvent> {
  const mediaType = response.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType !== 'text/event-stream' || response.body === null) throw invalidResponse();
  signal?.throwIfAborted();

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  let frameLines: string[] = [];
  let frameCharacters = 0;
  let totalBytes = 0;
  let terminal: AssistantTerminalEvent | undefined;

  function takeLine(final: boolean): string | undefined {
    let index = -1;
    for (let position = 0; position < pending.length; position += 1) {
      const character = pending[position];
      if (character === '\n' || character === '\r') {
        if (character === '\r' && position === pending.length - 1 && !final) return undefined;
        index = position;
        break;
      }
    }
    if (index === -1) return undefined;

    const line = pending.slice(0, index);
    const isCrLf = pending[index] === '\r' && pending[index + 1] === '\n';
    pending = pending.slice(index + (isCrLf ? 2 : 1));
    return line;
  }

  function dispatchFrame(): void {
    if (frameLines.length === 0) return;

    let id: string | undefined;
    let event: string | undefined;
    const dataLines: string[] = [];

    for (const line of frameLines) {
      if (line.startsWith(':')) continue;
      const separator = line.indexOf(':');
      const field = separator === -1 ? line : line.slice(0, separator);
      let value = separator === -1 ? '' : line.slice(separator + 1);
      if (value.startsWith(' ')) value = value.slice(1);

      if (field === 'id') id = value;
      else if (field === 'event') event = value;
      else if (field === 'data') dataLines.push(value);
    }

    frameLines = [];
    frameCharacters = 0;
    if (dataLines.length === 0) return;
    if (terminal !== undefined) throw invalidResponse();

    let data: unknown;
    try {
      data = JSON.parse(dataLines.join('\n'));
    } catch {
      throw invalidResponse();
    }

    const parsed = assistantStreamEventSchema.safeParse({ id, event, data });
    if (!parsed.success) throw invalidResponse();

    if (parsed.data.event === 'status') {
      onStatus?.(parsed.data);
      return;
    }
    terminal = parsed.data;
  }

  function consumeLine(line: string): void {
    if (line === '') {
      dispatchFrame();
      return;
    }
    frameLines.push(line);
    frameCharacters += line.length;
    if (frameCharacters > MAX_FRAME_CHARACTERS) {
      throw invalidResponse();
    }
  }

  const cancelReader = () => {
    void reader.cancel(signal?.reason).catch(() => undefined);
  };
  signal?.addEventListener('abort', cancelReader, { once: true });

  try {
    while (true) {
      signal?.throwIfAborted();
      const { value, done } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;

      totalBytes += value.byteLength;
      if (totalBytes > MAX_STREAM_BYTES) throw invalidResponse();
      pending += decoder.decode(value, { stream: true });

      let line = takeLine(false);
      while (line !== undefined) {
        consumeLine(line);
        line = takeLine(false);
      }
      if (pending.length > MAX_FRAME_CHARACTERS) throw invalidResponse();
    }

    pending += decoder.decode();
    let line = takeLine(true);
    while (line !== undefined) {
      consumeLine(line);
      line = takeLine(true);
    }
    if (pending.length > 0) consumeLine(pending);
    dispatchFrame();

    if (terminal === undefined) throw invalidResponse();
    return terminal;
  } catch (error) {
    signal?.throwIfAborted();
    await reader.cancel().catch(() => undefined);
    if (error instanceof ApiError) throw error;
    throw invalidResponse();
  } finally {
    signal?.removeEventListener('abort', cancelReader);
    reader.releaseLock();
  }
}
