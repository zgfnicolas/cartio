// Endpoints TEMPORALES de medición del esqueleto desplegado (#31, docs/plans/31-deployed-skeleton.md).
// Viven solo en la rama chore/31-diagnosticos-render, que nunca se mergea.
import { createHash, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { Router, type Request, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { DataType } from '@huggingface/transformers';
import { sendProblem } from '../middlewares/problem.ts';

const DIAG_TOKEN_MIN_LENGTH = 32;
const DTYPES = ['fp32', 'fp16', 'q8', 'int8', 'uint8', 'q4'] as const satisfies readonly DataType[];

export type DiagnosticsEnv = {
  DIAG_TOKEN: string;
  MAILJET_API_KEY: string | undefined;
  MAILJET_API_SECRET: string | undefined;
  MAIL_FROM: string | undefined;
  DIAG_MAIL_TO: string | undefined;
  EMBEDDINGS_MODEL: string;
  EMBEDDINGS_DTYPE: (typeof DTYPES)[number];
};

type Embedder = (text: string) => Promise<{ dims: number[] }>;

export type DiagnosticsDeps = {
  env: DiagnosticsEnv;
  fetchImpl?: typeof fetch;
  loadEmbedder?: (model: string, dtype: DataType) => Promise<Embedder>;
  sseIntervalMs?: number;
  sseEvents?: number;
};

const blank = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value;

/** `null` si los diagnósticos están apagados; si están prendidos y mal configurados, lanza. */
export function loadDiagnosticsEnv(
  source: Readonly<Record<string, string | undefined>>,
): DiagnosticsEnv | null {
  if (source.DIAG_ENABLED !== '1') return null;
  const token = blank(source.DIAG_TOKEN);
  if (token === undefined || token.length < DIAG_TOKEN_MIN_LENGTH) {
    throw new Error(
      'Configuración inválida de la API:\n- DIAG_TOKEN: tiene que tener 32 caracteres o más',
    );
  }
  const dtype = blank(source.EMBEDDINGS_DTYPE) ?? 'q8';
  const knownDtype = DTYPES.find((value) => value === dtype);
  if (knownDtype === undefined) {
    throw new Error(
      `Configuración inválida de la API:\n- EMBEDDINGS_DTYPE: tiene que ser ${DTYPES.join(', ')}`,
    );
  }
  return {
    DIAG_TOKEN: token,
    MAILJET_API_KEY: blank(source.MAILJET_API_KEY),
    MAILJET_API_SECRET: blank(source.MAILJET_API_SECRET),
    MAIL_FROM: blank(source.MAIL_FROM),
    DIAG_MAIL_TO: blank(source.DIAG_MAIL_TO),
    EMBEDDINGS_MODEL: blank(source.EMBEDDINGS_MODEL) ?? 'Xenova/multilingual-e5-small',
    EMBEDDINGS_DTYPE: knownDtype,
  };
}

const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

// Sin el token correcto, la ruta "no existe": 404 igual que cualquier ruta desconocida.
function requireDiagToken(token: string): RequestHandler {
  const expected = sha256(token);
  return (req, res, next) => {
    const header = req.headers['x-diag-token'];
    if (typeof header !== 'string' || !timingSafeEqual(sha256(header), expected)) {
      sendProblem(res, { status: 404, code: 'not_found', title: 'No encontramos esta ruta' });
      return;
    }
    next();
  };
}

const FORWARDING_HEADER =
  /^(x-forwarded-|x-real-ip$|x-vercel-forwarded-for$|true-client-ip$|forwarded$|via$)/;

// req.ip para cada valor de `trust proxy` numérico: la dirección a N saltos del socket.
function ipByHops(req: Request): Record<string, string | null> {
  const forwarded = (req.get('x-forwarded-for') ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .reverse();
  const chain = [req.socket.remoteAddress ?? null, ...forwarded];
  return Object.fromEntries(
    [0, 1, 2, 3].map((hops) => [String(hops), chain[Math.min(hops, chain.length - 1)] ?? null]),
  );
}

// "Cartio <no-reply@ejemplo.com>" → { Name: 'Cartio', Email: 'no-reply@ejemplo.com' }.
function parseMailFrom(from: string): { Name?: string; Email: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  if (!match?.[2]) return { Email: from.trim() };
  return match[1] ? { Name: match[1], Email: match[2] } : { Email: match[2] };
}

const toMb = (bytes: number): number => Math.round((bytes / 1024 / 1024) * 10) / 10;

function memorySnapshot(): Record<string, number> {
  const { rss, heapTotal, heapUsed, external, arrayBuffers } = process.memoryUsage();
  return {
    rssMb: toMb(rss),
    heapTotalMb: toMb(heapTotal),
    heapUsedMb: toMb(heapUsed),
    externalMb: toMb(external),
    arrayBuffersMb: toMb(arrayBuffers),
  };
}

async function loadTransformersEmbedder(model: string, dtype: DataType): Promise<Embedder> {
  // import() dinámico: el modelo y onnxruntime se cargan recién al medir, no al arrancar.
  const { pipeline } = await import('@huggingface/transformers');
  const extractor = await pipeline('feature-extraction', model, { dtype });
  return async (text) => {
    const output = await extractor(text, { pooling: 'mean', normalize: true });
    return { dims: output.dims };
  };
}

export function createDiagnosticsRouter(deps: DiagnosticsDeps): Router {
  const { env } = deps;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const loadEmbedder = deps.loadEmbedder ?? loadTransformersEmbedder;
  const sseIntervalMs = deps.sseIntervalMs ?? 1000;
  const sseEvents = deps.sseEvents ?? 10;
  let embedder: Promise<Embedder> | undefined;

  const router = Router();
  router.use(requireDiagToken(env.DIAG_TOKEN));

  // ¿El rewrite de Vercel entrega los eventos de a uno o los junta hasta el final?
  router.get('/sse', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    let sent = 0;
    const timer = setInterval(() => {
      sent += 1;
      res.write(`data: ${JSON.stringify({ n: sent, at: new Date().toISOString() })}\n\n`);
      if (sent >= sseEvents) {
        clearInterval(timer);
        res.end();
      }
    }, sseIntervalMs);
    req.on('close', () => clearInterval(timer));
  });

  // Para fijar TRUST_PROXY_HOPS: qué cadena de X-Forwarded-For llega a Express.
  router.get('/proxy', (req, res) => {
    const forwardingHeaders = Object.fromEntries(
      Object.entries(req.headers).filter(([name]) => FORWARDING_HEADER.test(name)),
    );
    res.set('Cache-Control', 'no-store').json({
      remoteAddress: req.socket.remoteAddress ?? null,
      forwardingHeaders,
      ipByHops: ipByHops(req),
    });
  });

  const mailLimiter = rateLimit({
    windowMs: 60_000,
    limit: 1,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      sendProblem(res, {
        status: 429,
        code: 'rate_limited',
        title: 'Un mail por minuto como máximo',
      }),
  });

  router.post('/mail', mailLimiter, async (_req, res) => {
    const { MAILJET_API_KEY, MAILJET_API_SECRET, MAIL_FROM, DIAG_MAIL_TO } = env;
    if (!MAILJET_API_KEY || !MAILJET_API_SECRET || !MAIL_FROM || !DIAG_MAIL_TO) {
      sendProblem(res, {
        status: 503,
        code: 'mail_not_configured',
        title: 'Faltan las variables de Mailjet o DIAG_MAIL_TO',
      });
      return;
    }
    const auth = Buffer.from(`${MAILJET_API_KEY}:${MAILJET_API_SECRET}`).toString('base64');
    try {
      const response = await fetchImpl('https://api.mailjet.com/v3.1/send', {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          Messages: [
            {
              From: parseMailFrom(MAIL_FROM),
              To: [{ Email: DIAG_MAIL_TO }],
              Subject: 'Cartio: prueba de Mailjet desde Render',
              TextPart: `Si te llegó este mail, la API de Render puede mandar mails por Mailjet (${new Date().toISOString()}).`,
            },
          ],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await response.json().catch(() => null)) as {
        Messages?: { Status?: string }[];
      } | null;
      res
        .status(response.ok ? 202 : 502)
        .set('Cache-Control', 'no-store')
        .json({
          mailjetHttpStatus: response.status,
          messageStatus: body?.Messages?.[0]?.Status ?? null,
        });
    } catch {
      sendProblem(res, { status: 504, code: 'mailjet_unreachable', title: 'Mailjet no respondió' });
    }
  });

  // Memoria con el modelo cargado. La primera vez lo descarga y lo carga; las siguientes, reusa.
  router.get('/memory', async (_req, res) => {
    const cached = embedder !== undefined;
    const before = memorySnapshot();
    const start = performance.now();
    try {
      embedder ??= loadEmbedder(env.EMBEDDINGS_MODEL, env.EMBEDDINGS_DTYPE);
      const embed = await embedder;
      const loadMs = Math.round(performance.now() - start);
      const { dims } = await embed('query: ¿dónde se come el mejor asado?');
      res.set('Cache-Control', 'no-store').json({
        model: env.EMBEDDINGS_MODEL,
        dtype: env.EMBEDDINGS_DTYPE,
        cached,
        loadMs,
        totalMs: Math.round(performance.now() - start),
        dims,
        before,
        after: memorySnapshot(),
      });
    } catch (error) {
      embedder = undefined;
      res
        .status(500)
        .set('Cache-Control', 'no-store')
        .json({
          error: error instanceof Error ? error.message : 'error desconocido',
          before,
          after: memorySnapshot(),
        });
    }
  });

  return router;
}
