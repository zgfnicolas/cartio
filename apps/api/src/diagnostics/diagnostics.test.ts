import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'vitest';
import { createApp } from '../app.ts';
import {
  createDiagnosticsRouter,
  loadDiagnosticsEnv,
  type DiagnosticsDeps,
  type DiagnosticsEnv,
} from './diagnostics.ts';

const TOKEN = 't'.repeat(40);
const MAIL_ENV: DiagnosticsEnv = {
  DIAG_TOKEN: TOKEN,
  MAILJET_API_KEY: 'key',
  MAILJET_API_SECRET: 'secret',
  MAIL_FROM: 'Cartio <remitente@example.test>',
  DIAG_MAIL_TO: 'destino@example.test',
  EMBEDDINGS_MODEL: 'modelo-de-prueba',
  EMBEDDINGS_DTYPE: 'q8',
};

async function serve(deps: Partial<DiagnosticsDeps> = {}): Promise<string> {
  const app = createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    diagnostics: createDiagnosticsRouter({ env: MAIL_ENV, ...deps }),
  });
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  servers.push(server);
  const { port } = server.address() as AddressInfo;
  return `http://localhost:${port}/api/_diag`;
}

const withToken = { headers: { 'x-diag-token': TOKEN } };
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
  );
});

describe('loadDiagnosticsEnv', () => {
  it('sin DIAG_ENABLED=1 los diagnósticos quedan apagados', () => {
    assert.equal(loadDiagnosticsEnv({ DIAG_TOKEN: TOKEN }), null);
  });

  it('con DIAG_ENABLED=1 exige un DIAG_TOKEN de 32 caracteres o más, sin mostrarlo', () => {
    assert.throws(
      () => loadDiagnosticsEnv({ DIAG_ENABLED: '1', DIAG_TOKEN: 'corto' }),
      (error: Error) => {
        assert.match(error.message, /- DIAG_TOKEN: /);
        assert.ok(!error.message.includes('corto'));
        return true;
      },
    );
  });

  it('usa el modelo multilingual-e5-small en q8 por defecto', () => {
    const env = loadDiagnosticsEnv({ DIAG_ENABLED: '1', DIAG_TOKEN: TOKEN });
    assert.equal(env?.EMBEDDINGS_MODEL, 'Xenova/multilingual-e5-small');
    assert.equal(env?.EMBEDDINGS_DTYPE, 'q8');
  });

  it('rechaza un EMBEDDINGS_DTYPE desconocido', () => {
    assert.throws(
      () => loadDiagnosticsEnv({ DIAG_ENABLED: '1', DIAG_TOKEN: TOKEN, EMBEDDINGS_DTYPE: 'x' }),
      /- EMBEDDINGS_DTYPE: /,
    );
  });
});

describe('diagnósticos', () => {
  it('sin el token o con otro responden 404, como una ruta que no existe', async () => {
    const base = await serve();
    const withoutToken = await fetch(`${base}/proxy`);
    assert.equal(withoutToken.status, 404);
    assert.equal(((await withoutToken.json()) as { code: string }).code, 'not_found');
    const wrongToken = await fetch(`${base}/proxy`, { headers: { 'x-diag-token': 'otro' } });
    assert.equal(wrongToken.status, 404);
  });

  it('proxy devuelve la cadena de X-Forwarded-For sin repetir el token', async () => {
    const base = await serve();
    const res = await fetch(`${base}/proxy`, {
      headers: { ...withToken.headers, 'x-forwarded-for': '203.0.113.7, 198.51.100.2' },
    });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(!text.includes(TOKEN));
    const body = JSON.parse(text) as { ipByHops: Record<string, string | null> };
    assert.equal(body.ipByHops['1'], '198.51.100.2');
    assert.equal(body.ipByHops['2'], '203.0.113.7');
    assert.equal(body.ipByHops['3'], '203.0.113.7');
  });

  it('sse manda los eventos configurados y cierra', async () => {
    const base = await serve({ sseIntervalMs: 5, sseEvents: 3 });
    const res = await fetch(`${base}/sse`, withToken);
    assert.match(res.headers.get('content-type') ?? '', /^text\/event-stream/);
    const events = (await res.text()).split('\n\n').filter(Boolean);
    assert.equal(events.length, 3);
    assert.match(events[2] ?? '', /"n":3/);
  });

  it('mail llama a Mailjet con el destinatario fijo y responde 202', async () => {
    let call: { url: string; body: string } | undefined;
    const fetchImpl: typeof fetch = (input, init) => {
      const url = input instanceof Request ? input.url : input.toString();
      call = { url, body: typeof init?.body === 'string' ? init.body : '' };
      return Promise.resolve(Response.json({ Messages: [{ Status: 'success' }] }));
    };
    const base = await serve({ fetchImpl });
    const res = await fetch(`${base}/mail`, { method: 'POST', ...withToken });
    assert.equal(res.status, 202);
    assert.deepEqual(await res.json(), { mailjetHttpStatus: 200, messageStatus: 'success' });
    assert.equal(call?.url, 'https://api.mailjet.com/v3.1/send');
    const sent = JSON.parse(call?.body ?? '') as {
      Messages: { From: unknown; To: { Email: string }[] }[];
    };
    assert.deepEqual(sent.Messages[0]?.From, { Name: 'Cartio', Email: 'remitente@example.test' });
    assert.deepEqual(sent.Messages[0]?.To, [{ Email: 'destino@example.test' }]);
  });

  it('mail permite uno por minuto', async () => {
    const fetchImpl: typeof fetch = () => Promise.resolve(Response.json({ Messages: [{}] }));
    const base = await serve({ fetchImpl });
    assert.equal((await fetch(`${base}/mail`, { method: 'POST', ...withToken })).status, 202);
    const second = await fetch(`${base}/mail`, { method: 'POST', ...withToken });
    assert.equal(second.status, 429);
  });

  it('mail responde 503 si falta la configuración de Mailjet', async () => {
    const app = createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      diagnostics: createDiagnosticsRouter({ env: { ...MAIL_ENV, MAILJET_API_KEY: undefined } }),
    });
    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    servers.push(server);
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://localhost:${port}/api/_diag/mail`, {
      method: 'POST',
      ...withToken,
    });
    assert.equal(res.status, 503);
    assert.equal(((await res.json()) as { code: string }).code, 'mail_not_configured');
  });

  it('memory carga el modelo una sola vez y devuelve la memoria antes y después', async () => {
    let loads = 0;
    const base = await serve({
      loadEmbedder: () => {
        loads += 1;
        return Promise.resolve(() => Promise.resolve({ dims: [1, 384] }));
      },
    });
    const first = (await (await fetch(`${base}/memory`, withToken)).json()) as {
      cached: boolean;
      dims: number[];
      before: { rssMb: number };
      after: { rssMb: number };
    };
    assert.equal(first.cached, false);
    assert.deepEqual(first.dims, [1, 384]);
    assert.equal(typeof first.before.rssMb, 'number');
    assert.equal(typeof first.after.rssMb, 'number');
    const second = (await (await fetch(`${base}/memory`, withToken)).json()) as { cached: boolean };
    assert.equal(second.cached, true);
    assert.equal(loads, 1);
  });
});
