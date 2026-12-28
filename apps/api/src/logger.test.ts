import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { LOG_REDACT_PATHS } from './logger.ts';

describe('logger', () => {
  it('rn42 nunca registra el texto libre de las personas', () => {
    const lines: string[] = [];
    const log = pino(
      { redact: { paths: LOG_REDACT_PATHS, censor: '[REDACTED]' } },
      { write: (line: string) => lines.push(line) },
    );

    log.info(
      {
        q: 'parrilla secreta',
        question: 'Mi cel es 11-5555-1234',
        body: 'juan@gmail.com',
        req: {
          body: { q: 'cafe oculto', comment: 'x 5555' },
          query: { q: 'direccion reservada' },
          headers: {
            referer: 'https://cartio-ar.vercel.app/?q=referer-secreto',
            referrer: 'https://cartio-ar.vercel.app/?q=referrer-secreto',
          },
        },
      },
      'prueba',
    );

    expect(lines.join('')).not.toMatch(
      /5555|juan|parrilla secreta|cafe oculto|direccion reservada|referer-secreto|referrer-secreto/u,
    );
    expect(lines.join('')).toContain('[REDACTED]');
  });
});
