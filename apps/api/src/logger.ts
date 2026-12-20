import pino from 'pino';
import { FREE_TEXT_LOG_PATHS } from './log-redaction.ts';

// Campos que nunca se registran: secretos, ubicación y texto libre.
export const LOG_REDACT_PATHS = [
  'password',
  'token',
  'refreshToken',
  'authorization',
  'cookie',
  'location',
  'latitude',
  'longitude',
  'lat',
  'lng',
  'accuracy',
  ...FREE_TEXT_LOG_PATHS,
];

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  redact: {
    paths: LOG_REDACT_PATHS,
    censor: '[REDACTED]',
  },
});
