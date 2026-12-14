import { createHash, randomBytes } from 'node:crypto';

export const createOpaqueAuthToken = (): string => randomBytes(32).toString('base64url');

export const hashOpaqueAuthToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
