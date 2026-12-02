import type { Response } from 'express';

export type Problem = { status: number; code: string; title: string };

// Helper transitorio: #32 lo absorbe en el middleware único de errores RFC 9457.
export function sendProblem(res: Response, problem: Problem): void {
  res.status(problem.status).type('application/problem+json').json({
    type: 'about:blank',
    title: problem.title,
    status: problem.status,
    code: problem.code,
  });
}
