import { createHmac } from 'node:crypto';

const TEST_ISSUER = 'cartio-integration-tests';
const TEST_AUDIENCE = 'cartio-api-tests';
const TEST_SIGNING_KEY = 'only-for-tests-never-load-production-secrets';

type TestSessionOptions = {
  userId: string;
  role?: 'customer' | 'admin';
  now?: Date;
};

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function createTestSession({
  userId,
  role = 'customer',
  now = new Date(),
}: TestSessionOptions): string {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({
    iss: TEST_ISSUER,
    aud: TEST_AUDIENCE,
    sub: userId,
    role,
    iat: issuedAt,
    exp: issuedAt + 900,
  });
  const content = `${header}.${payload}`;
  const signature = createHmac('sha256', TEST_SIGNING_KEY).update(content).digest('base64url');
  return `${content}.${signature}`;
}
