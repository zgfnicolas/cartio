import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createMailjetTransport, MailDeliveryError } from './transports.ts';

const message = {
  to: 'persona@example.test',
  subject: 'Asunto',
  text: 'Texto',
  html: '<p>Texto</p>',
};
const credentials = { apiKey: 'clave', apiSecret: 'secreta' };
const from = { name: 'Cartio', email: 'remitente@example.test' };

function captureFetch(response: Response): {
  fetchImpl: typeof fetch;
  calls: { url: string; init: RequestInit | undefined }[];
} {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    calls.push({ url: input instanceof Request ? input.url : input.toString(), init });
    return Promise.resolve(response);
  };
  return { fetchImpl, calls };
}

describe('createMailjetTransport', () => {
  it('manda el mail a la API v3.1 con autenticación Basic', async () => {
    const { fetchImpl, calls } = captureFetch(Response.json({ Messages: [{ Status: 'success' }] }));
    await createMailjetTransport(credentials, from, { fetchImpl }).send(message);

    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, 'https://api.mailjet.com/v3.1/send');
    const headers = calls[0]?.init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, `Basic ${Buffer.from('clave:secreta').toString('base64')}`);
    const body = JSON.parse(typeof calls[0]?.init?.body === 'string' ? calls[0].init.body : '') as {
      Messages: Record<string, unknown>[];
    };
    assert.deepEqual(body.Messages[0], {
      From: { Email: 'remitente@example.test', Name: 'Cartio' },
      To: [{ Email: 'persona@example.test' }],
      Subject: 'Asunto',
      TextPart: 'Texto',
      HTMLPart: '<p>Texto</p>',
    });
  });

  it('un 4xx o 5xx de Mailjet es un error de entrega con el status y sin la dirección', async () => {
    const { fetchImpl } = captureFetch(new Response('{}', { status: 401 }));
    await assert.rejects(
      createMailjetTransport(credentials, from, { fetchImpl }).send(message),
      (error: unknown) => {
        assert.ok(error instanceof MailDeliveryError);
        assert.equal(error.reason, 'http_status');
        assert.equal(error.status, 401);
        assert.ok(!error.message.includes('persona@example.test'));
        return true;
      },
    );
  });

  it('un mensaje que Mailjet no acepta es un error de entrega', async () => {
    const { fetchImpl } = captureFetch(Response.json({ Messages: [{ Status: 'error' }] }));
    await assert.rejects(
      createMailjetTransport(credentials, from, { fetchImpl }).send(message),
      (error: unknown) => error instanceof MailDeliveryError && error.reason === 'rejected',
    );
  });

  it('una falla de red es un error de entrega de tipo network', async () => {
    const fetchImpl: typeof fetch = () => Promise.reject(new TypeError('fetch failed'));
    await assert.rejects(
      createMailjetTransport(credentials, from, { fetchImpl }).send(message),
      (error: unknown) => error instanceof MailDeliveryError && error.reason === 'network',
    );
  });

  it('corta por timeout si Mailjet no responde', async () => {
    const fetchImpl: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
      });
    await assert.rejects(
      createMailjetTransport(credentials, from, { fetchImpl, timeoutMs: 20 }).send(message),
      (error: unknown) => error instanceof MailDeliveryError && error.reason === 'timeout',
    );
  });
});
