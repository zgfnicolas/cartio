import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  redact: {
    paths: [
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
    ],
    censor: '[REDACTED]',
  },
});
