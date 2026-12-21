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
        question: 'Mi cel es 11-5555-1234',
        body: 'juan@gmail.com',
        req: { body: { comment: 'x 5555' } },
      },
      'prueba',
    );

    expect(lines.join('')).not.toMatch(/5555|juan/u);
    expect(lines.join('')).toContain('[REDACTED]');
  });
});
