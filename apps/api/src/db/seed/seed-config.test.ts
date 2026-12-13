import { describe, expect, it } from 'vitest';
import { resolveSeedConfig } from './seed-config.ts';

const DEMO = 'una-contraseña-de-demo';
const ADMIN = 'otra-contraseña-del-admin';
const POOLER = 'aws-2-us-east-1.pooler.supabase.com:5432/postgres';
const REMOTE_URL =
  'postgresql://postgres.abcdefgh:secreto@aws-2-us-east-1.pooler.supabase.com:5432/postgres';

// Entorno de una base remota con todos los permisos; cada caso rompe una sola cosa.
const remote = (extra: Record<string, string | undefined> = {}) => ({
  DATABASE_URL: REMOTE_URL,
  SEED_ALLOW_REMOTE: '1',
  SEED_CONFIRM_TARGET: POOLER,
  DEMO_SEED_PASSWORD: DEMO,
  ADMIN_SEED_PASSWORD: ADMIN,
  ...extra,
});
const storage = {
  SUPABASE_URL: 'https://abcdefgh.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'clave-de-servicio',
};

describe('resolveSeedConfig: base local', () => {
  it('corre sin permisos extra y el admin cae en la contraseña de demo', () => {
    const config = resolveSeedConfig({ DEMO_SEED_PASSWORD: DEMO });
    expect(config.isLocal).toBe(true);
    expect(config.adminPassword).toBe(DEMO);
    expect(config.storage).toBeNull();
  });

  it('no sube fotos aunque haya claves de Storage', () => {
    const config = resolveSeedConfig({ DEMO_SEED_PASSWORD: DEMO, ...storage });
    expect(config.storage).toBeNull();
    expect(config.notices.join(' ')).toMatch(/base es local/);
  });
});

describe('resolveSeedConfig: base remota', () => {
  it('con todo en regla devuelve la configuración y el destino sin credenciales', () => {
    const config = resolveSeedConfig(remote());
    expect(config.isLocal).toBe(false);
    expect(config.targetLabel).toBe(POOLER);
    expect(config.targetLabel).not.toContain('secreto');
  });

  it('se niega sin SEED_ALLOW_REMOTE=1', () => {
    expect(() => resolveSeedConfig(remote({ SEED_ALLOW_REMOTE: undefined }))).toThrow(
      /SEED_ALLOW_REMOTE=1/,
    );
  });

  it('se niega si no se confirma el destino, y dice cuál es', () => {
    expect(() => resolveSeedConfig(remote({ SEED_CONFIRM_TARGET: undefined }))).toThrow(
      `SEED_CONFIRM_TARGET=${POOLER}`,
    );
  });

  it('se niega si el destino confirmado es otro', () => {
    expect(() =>
      resolveSeedConfig(remote({ SEED_CONFIRM_TARGET: 'otro.supabase.com:5432/postgres' })),
    ).toThrow(/confirmá el destino/);
  });

  it('se niega con NODE_ENV=production aunque todo lo demás esté bien', () => {
    expect(() => resolveSeedConfig(remote({ NODE_ENV: 'production' }))).toThrow(/production/);
  });

  it('no filtra la contraseña de la base en ningún error', () => {
    for (const extra of [
      { SEED_ALLOW_REMOTE: undefined },
      { SEED_CONFIRM_TARGET: undefined },
      { NODE_ENV: 'production' },
    ]) {
      expect(() => resolveSeedConfig(remote(extra))).toThrow(
        expect.objectContaining({ message: expect.not.stringContaining('secreto') as string }),
      );
    }
  });

  it.each([
    ['contraseña de demo corta', { DEMO_SEED_PASSWORD: 'corta' }, /DEMO_SEED_PASSWORD/],
    ['sin contraseña de demo', { DEMO_SEED_PASSWORD: undefined }, /DEMO_SEED_PASSWORD/],
    ['sin contraseña de admin', { ADMIN_SEED_PASSWORD: undefined }, /ADMIN_SEED_PASSWORD/],
    ['contraseña de admin corta', { ADMIN_SEED_PASSWORD: 'corta' }, /al menos 12/],
    ['admin igual a demo', { ADMIN_SEED_PASSWORD: DEMO }, /distinta de DEMO_SEED_PASSWORD/],
  ])('rechaza: %s', (_name, extra, message) => {
    expect(() => resolveSeedConfig(remote(extra))).toThrow(message);
  });

  it('rechaza una URL que trae ?host= en la consulta', () => {
    expect(() =>
      resolveSeedConfig({
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db?host=otra-maquina',
        DEMO_SEED_PASSWORD: DEMO,
      }),
    ).toThrow(/host/);
  });
});

describe('resolveSeedConfig: fotos en Storage', () => {
  it('sube cuando el proyecto de Storage es el de la base (usuario del pooler)', () => {
    expect(resolveSeedConfig(remote(storage)).storage?.bucket).toBe('images');
  });

  it('sube cuando el proyecto coincide con el host de la conexión directa', () => {
    const config = resolveSeedConfig(
      remote({
        DATABASE_URL: 'postgresql://postgres:secreto@db.abcdefgh.supabase.co:5432/postgres',
        SEED_CONFIRM_TARGET: 'db.abcdefgh.supabase.co:5432/postgres',
        ...storage,
      }),
    );
    expect(config.storage).not.toBeNull();
  });

  it('se niega si Storage es de otro proyecto que la base', () => {
    expect(() =>
      resolveSeedConfig(remote({ ...storage, SUPABASE_URL: 'https://zzzzzzzz.supabase.co' })),
    ).toThrow(/mismo proyecto/);
  });

  it('sin claves carga los datos y avisa que no sube fotos', () => {
    const config = resolveSeedConfig(remote());
    expect(config.storage).toBeNull();
    expect(config.notices.join(' ')).toMatch(/no se suben las fotos/);
  });

  it('con las claves a medias, falla en vez de seguir', () => {
    expect(() => resolveSeedConfig(remote({ SUPABASE_URL: storage.SUPABASE_URL }))).toThrow(
      /SUPABASE_SERVICE_ROLE_KEY/,
    );
  });
});
