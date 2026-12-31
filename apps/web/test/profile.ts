import { profileResponseSchema, type ProfileResponse } from '@cartio/shared';
import { http, HttpResponse } from 'msw';

import { problem } from './api-responses';
import { server } from './msw-server';
import { apiUrl } from './session';

/** Perfil de prueba, validado con el esquema de `packages/shared`. */
export function buildProfile(overrides: Partial<ProfileResponse> = {}): ProfileResponse {
  return profileResponseSchema.parse({
    id: '0b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b',
    name: 'Ana',
    email: 'ana@example.com',
    role: 'customer',
    emailVerified: true,
    sharedAccount: false,
    photoUrl: null,
    ...overrides,
  });
}

/** `GET /me` responde con el perfil si llega con un access token. */
export function serveProfile(profile: ProfileResponse = buildProfile()) {
  server.use(
    http.get(apiUrl('/me'), ({ request }) =>
      request.headers.get('Authorization')
        ? HttpResponse.json(profile)
        : problem(401, 'unauthenticated'),
    ),
  );
  return profile;
}
