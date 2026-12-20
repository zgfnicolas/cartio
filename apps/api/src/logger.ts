import pino from 'pino';

// Campos que nunca se registran: secretos, ubicación y texto libre de las personas (RN-42, #322).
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
  'question',
  'body',
  'title',
  'comment',
  'history',
  'req.body.question',
  'req.body.body',
  'req.body.title',
  'req.body.comment',
  'req.body.history',
];

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  redact: {
    paths: LOG_REDACT_PATHS,
    censor: '[REDACTED]',
  },
});
