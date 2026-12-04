import { createAccessTokenService, type AccessTokenPrincipal } from '../../src/lib/access-token.ts';

export const TEST_JWT_SECRET = 'only-for-tests-never-load-production-secrets-0123456789';

type TestSessionOptions = Omit<AccessTokenPrincipal, 'emailVerified'> & {
  emailVerified?: boolean;
  now?: Date;
};

export function createTestSession({
  userId,
  role = 'customer',
  emailVerified = false,
  now = new Date(),
}: TestSessionOptions): Promise<string> {
  return createAccessTokenService({ secret: TEST_JWT_SECRET, now: () => now }).sign({
    userId,
    role,
    emailVerified,
  });
}
