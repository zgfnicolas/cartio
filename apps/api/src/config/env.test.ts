import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { loadEnv } from './env.ts';

const LONG_SECRET = 'a'.repeat(32);
const PRODUCTION_BASE = {
  NODE_ENV: 'production',
  // Sin credenciales y con un host reservado para pruebas (.test).
  DATABASE_URL: 'postgresql://db.example.test:5432/postgres',
};

describe('loadEnv', () => {
  it('en desarrollo sin variables usa los valores por defecto', () => {
    const env = loadEnv({});
    assert.equal(env.NODE_ENV, 'development');
    assert.equal(env.PORT, 3000);
    assert.equal(env.TRUST_PROXY_HOPS, 0);
    assert.equal(env.PROXY_SECRET, undefined);
    assert.equal(env.JWT_SECRET, undefined);
    assert.equal(env.REFRESH_TOKEN_TTL_DAYS, 7);
    assert.equal(env.DATABASE_URL, 'postgresql://cartio:cartio@localhost:5432/cartio');
    assert.equal(env.LLM_BASE_URL, 'https://api.groq.com/openai/v1');
    assert.equal(env.LLM_API_KEY, undefined);
    assert.equal(env.LLM_MODEL, 'openai/gpt-oss-120b');
    assert.equal(env.LLM_FALLBACK_MODEL, 'openai/gpt-oss-20b');
    assert.equal(env.EMBEDDINGS_PRELOAD, true);
    assert.equal(env.ASSISTANT_DAILY_TOKEN_LIMIT, 150_000);
    assert.equal(env.DEMO_MODE, false);
    assert.equal(env.ADMIN_CONTACT_EMAIL, undefined);
  });

  it('ASSISTANT_DAILY_TOKEN_LIMIT acepta un entero dentro del rango y rechaza lo demás sin exponerlo (#278)', () => {
    assert.equal(
      loadEnv({ ASSISTANT_DAILY_TOKEN_LIMIT: '90000' }).ASSISTANT_DAILY_TOKEN_LIMIT,
      90_000,
    );
    assert.equal(loadEnv({ ASSISTANT_DAILY_TOKEN_LIMIT: '' }).ASSISTANT_DAILY_TOKEN_LIMIT, 150_000);
    for (const invalid of ['mucho', '12.5', '-1', '9999', '100000001']) {
      assert.throws(
        () => loadEnv({ ASSISTANT_DAILY_TOKEN_LIMIT: invalid }),
        (error: Error) => {
          assert.match(error.message, /- ASSISTANT_DAILY_TOKEN_LIMIT: /);
          assert.ok(!error.message.includes(invalid));
          return true;
        },
      );
    }
  });

  it('ADMIN_CONTACT_EMAIL normaliza un email válido y rechaza valores inválidos sin exponerlos (#291)', () => {
    assert.equal(
      loadEnv({ ADMIN_CONTACT_EMAIL: '  Altas@Cartio.Example  ' }).ADMIN_CONTACT_EMAIL,
      'altas@cartio.example',
    );
    assert.equal(loadEnv({ ADMIN_CONTACT_EMAIL: '   ' }).ADMIN_CONTACT_EMAIL, undefined);
    assert.throws(
      () => loadEnv({ ADMIN_CONTACT_EMAIL: 'no-es-un-email' }),
      (error: Error) => {
        assert.match(error.message, /- ADMIN_CONTACT_EMAIL: /);
        assert.ok(!error.message.includes('no-es-un-email'));
        return true;
      },
    );
  });

  it('DEMO_MODE queda apagado por defecto, acepta true/false y rechaza otro valor sin exponerlo (#290)', () => {
    assert.equal(loadEnv({ DEMO_MODE: 'true' }).DEMO_MODE, true);
    assert.equal(loadEnv({ DEMO_MODE: 'TRUE' }).DEMO_MODE, true);
    assert.equal(loadEnv({ DEMO_MODE: 'false' }).DEMO_MODE, false);
    assert.equal(loadEnv({ DEMO_MODE: '' }).DEMO_MODE, false);
    assert.throws(
      () => loadEnv({ DEMO_MODE: 'secreto-raro' }),
      (error: Error) => {
        assert.match(error.message, /- DEMO_MODE: /);
        assert.ok(!error.message.includes('secreto-raro'));
        return true;
      },
    );
  });

  it('EMBEDDINGS_PRELOAD acepta false para desactivar la precarga y rechaza otro valor sin exponerlo (#266)', () => {
    assert.equal(loadEnv({ EMBEDDINGS_PRELOAD: 'false' }).EMBEDDINGS_PRELOAD, false);
    assert.equal(loadEnv({ EMBEDDINGS_PRELOAD: 'TRUE' }).EMBEDDINGS_PRELOAD, true);
    assert.equal(loadEnv({ EMBEDDINGS_PRELOAD: '' }).EMBEDDINGS_PRELOAD, true);
    assert.throws(
      () => loadEnv({ EMBEDDINGS_PRELOAD: 'quizás' }),
      (error: Error) => {
        assert.match(error.message, /- EMBEDDINGS_PRELOAD: /);
        assert.ok(!error.message.includes('quizás'));
        return true;
      },
    );
  });

  it('en producción exige la clave de Groq sin exponerla', () => {
    assert.throws(
      () =>
        loadEnv({
          ...PRODUCTION_BASE,
          JWT_SECRET: LONG_SECRET,
          PROXY_SECRET: LONG_SECRET,
        }),
      (error: Error) => {
        assert.match(error.message, /- LLM_API_KEY: falta/);
        assert.ok(!error.message.includes(LONG_SECRET));
        return true;
      },
    );

    assert.equal(
      loadEnv({
        ...PRODUCTION_BASE,
        JWT_SECRET: LONG_SECRET,
        PROXY_SECRET: LONG_SECRET,
        LLM_API_KEY: 'groq-test-key-not-real',
      }).LLM_API_KEY,
      'groq-test-key-not-real',
    );
  });

  it('rechaza endpoints LLM sin HTTPS y nombres de modelo malformados', () => {
    assert.throws(
      () =>
        loadEnv({
          LLM_BASE_URL: 'http://api.groq.com/openai/v1',
          LLM_MODEL: 'modelo con espacios',
          LLM_FALLBACK_MODEL: 'otro\nmodelo',
        }),
      (error: Error) => {
        assert.match(error.message, /- LLM_BASE_URL: /);
        assert.match(error.message, /- LLM_MODEL: /);
        assert.match(error.message, /- LLM_FALLBACK_MODEL: /);
        assert.ok(!error.message.includes('modelo con espacios'));
        return true;
      },
    );
  });

  it('acepta un vencimiento de refresh configurable en días', () => {
    assert.equal(loadEnv({ REFRESH_TOKEN_TTL_DAYS: '3' }).REFRESH_TOKEN_TTL_DAYS, 3);
  });

  it('rechaza plazos de refresh que no sean días enteros positivos válidos', () => {
    for (const raw of ['0', '-1', '1.5', '99999999999999999999']) {
      assert.throws(() => loadEnv({ REFRESH_TOKEN_TTL_DAYS: raw }), /- REFRESH_TOKEN_TTL_DAYS: /);
    }
  });

  it('valida una clave QR separada sin exponer su valor', () => {
    const qrSecret = 'clave-ficticia-del-qr-exclusiva-de-pruebas';
    assert.equal(loadEnv({ QR_TOKEN_SECRET: qrSecret }).QR_TOKEN_SECRET, qrSecret);
    assert.equal(loadEnv({}).QR_TOKEN_SECRET, undefined);
    assert.throws(
      () => loadEnv({ QR_TOKEN_SECRET: 'valor-corto' }),
      /- QR_TOKEN_SECRET: tiene que tener al menos 32 bytes/,
    );
    assert.throws(
      () => loadEnv({ QR_TOKEN_SECRET: qrSecret, JWT_SECRET: qrSecret }),
      /- QR_TOKEN_SECRET: tiene que ser distinta/,
    );
  });

  it('en producción exige JWT_SECRET', () => {
    assert.throws(
      () => loadEnv({ ...PRODUCTION_BASE, PROXY_SECRET: LONG_SECRET }),
      (error: Error) => {
        assert.match(error.message, /- JWT_SECRET: falta/);
        return true;
      },
    );
  });

  it('rechaza JWT_SECRET menor a 32 bytes sin mostrarlo', () => {
    const shortSecret = 'secreto-corto';
    assert.throws(
      () => loadEnv({ JWT_SECRET: shortSecret }),
      (error: Error) => {
        assert.match(error.message, /- JWT_SECRET: tiene que tener al menos 32 bytes/);
        assert.ok(!error.message.includes(shortSecret));
        return true;
      },
    );
  });

  it('en producción sin PROXY_SECRET corta el arranque y nombra la variable', () => {
    assert.throws(
      () => loadEnv(PRODUCTION_BASE),
      (error: Error) => {
        assert.match(error.message, /^Configuración inválida de la API:/);
        assert.match(error.message, /- PROXY_SECRET: falta/);
        return true;
      },
    );
  });

  it('en producción sin DATABASE_URL corta el arranque y nombra la variable', () => {
    const withoutUrl = { NODE_ENV: 'production', PROXY_SECRET: LONG_SECRET };
    assert.throws(
      () => loadEnv(withoutUrl),
      (error: Error) => {
        assert.match(error.message, /- DATABASE_URL: falta; en producción es obligatoria/);
        assert.doesNotMatch(error.message, /DB_PORT/);
        return true;
      },
    );
  });

  it('en desarrollo un DB_PORT inválido nombra DB_PORT y no DATABASE_URL, sin mostrar el valor', () => {
    assert.throws(
      () => loadEnv({ DB_PORT: 'abc5' }),
      (error: Error) => {
        assert.match(error.message, /- DB_PORT: /);
        assert.doesNotMatch(error.message, /DATABASE_URL/);
        assert.ok(!error.message.includes('abc5'));
        return true;
      },
    );
  });

  it('rechaza un PROXY_SECRET de menos de 32 caracteres sin mostrarlo en el mensaje', () => {
    const shortSecret = 'secreto-corto';
    assert.throws(
      () => loadEnv({ ...PRODUCTION_BASE, PROXY_SECRET: shortSecret }),
      (error: Error) => {
        assert.match(error.message, /- PROXY_SECRET: tiene que tener 32 caracteres o más/);
        assert.ok(!error.message.includes(shortSecret));
        return true;
      },
    );
  });

  it('rechaza PORT y TRUST_PROXY_HOPS inválidos en un solo error que nombra los dos', () => {
    assert.throws(
      () => loadEnv({ PORT: '99999', TRUST_PROXY_HOPS: 'abc' }),
      (error: Error) => {
        assert.match(error.message, /- PORT: /);
        assert.match(error.message, /- TRUST_PROXY_HOPS: /);
        assert.ok(!error.message.includes('99999'));
        assert.ok(!error.message.includes('abc'));
        return true;
      },
    );
  });

  it('rechaza los límites de rango de PORT y TRUST_PROXY_HOPS', () => {
    assert.throws(
      () => loadEnv({ PORT: '0', TRUST_PROXY_HOPS: '11' }),
      (error: Error) => {
        assert.match(error.message, /- PORT: /);
        assert.match(error.message, /- TRUST_PROXY_HOPS: /);
        return true;
      },
    );
    const env = loadEnv({ PORT: '65535', TRUST_PROXY_HOPS: '10' });
    assert.equal(env.PORT, 65535);
    assert.equal(env.TRUST_PROXY_HOPS, 10);
  });

  it('trata los valores vacíos como no definidos', () => {
    const env = loadEnv({ PORT: '', TRUST_PROXY_HOPS: '', PROXY_SECRET: '' });
    assert.equal(env.PORT, 3000);
    assert.equal(env.TRUST_PROXY_HOPS, 0);
    assert.equal(env.PROXY_SECRET, undefined);
  });

  it('en desarrollo también rechaza un PROXY_SECRET definido de menos de 32 caracteres', () => {
    assert.throws(() => loadEnv({ PROXY_SECRET: 'secreto-corto' }), /- PROXY_SECRET: /);
  });

  it('rechaza un NODE_ENV fuera de la lista', () => {
    assert.throws(() => loadEnv({ NODE_ENV: 'staging' }), /- NODE_ENV: /);
  });

  it('acepta un PROXY_SECRET de 32 caracteres o más en producción', () => {
    const env = loadEnv({
      ...PRODUCTION_BASE,
      JWT_SECRET: LONG_SECRET,
      PROXY_SECRET: LONG_SECRET,
      LLM_API_KEY: 'groq-test-key-not-real',
    });
    assert.equal(env.PROXY_SECRET, LONG_SECRET);
  });

  it('acepta JWT_SECRET de al menos 32 bytes en producción', () => {
    const env = loadEnv({
      ...PRODUCTION_BASE,
      PROXY_SECRET: LONG_SECRET,
      JWT_SECRET: LONG_SECRET,
      LLM_API_KEY: 'groq-test-key-not-real',
    });
    assert.equal(env.JWT_SECRET, LONG_SECRET);
  });

  it('rn40 sin BUSINESS_TZ usa la hora de Argentina', () => {
    assert.equal(loadEnv({}).BUSINESS_TZ, 'America/Argentina/Buenos_Aires');
    assert.equal(loadEnv({ BUSINESS_TZ: '' }).BUSINESS_TZ, 'America/Argentina/Buenos_Aires');
  });

  it('rn40 acepta otra zona IANA y rechaza una que no existe', () => {
    assert.equal(loadEnv({ BUSINESS_TZ: 'America/Montevideo' }).BUSINESS_TZ, 'America/Montevideo');
    assert.throws(() => loadEnv({ BUSINESS_TZ: 'Argentina' }), /- BUSINESS_TZ: /);
    assert.throws(() => loadEnv({ BUSINESS_TZ: 'UTC-3' }), /- BUSINESS_TZ: /);
  });
});
