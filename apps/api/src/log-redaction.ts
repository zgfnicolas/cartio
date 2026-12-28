// Texto libre de las personas: nunca se registra (RN-42, #322). Lo comparten el logger y pino-http (en un archivo aparte para que los tests puedan mockear el logger).
export const FREE_TEXT_LOG_PATHS = [
  'q',
  'question',
  'body',
  'title',
  'comment',
  'history',
  'req.body.q',
  'req.body.question',
  'req.body.body',
  'req.body.title',
  'req.body.comment',
  'req.body.history',
  'req.query.q',
  'req.headers.referer',
  'req.headers.referrer',
];
