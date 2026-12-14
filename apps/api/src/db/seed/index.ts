// Seed de la demo: vacía todas las tablas y recarga ~30 comercios de Corrientes capital con sus
// menús, 42 personas y su historial, en una transacción (idempotente, ids fijos y fechas
// relativas a ahora). Uso: DEMO_SEED_PASSWORD en el .env de la API y npm run db:seed.
// Qué carga y cómo se verifica: docs/plans/104-demo-seed.md. Los guardias (base remota, destino
// confirmado, contraseñas, Storage) están en seed-config.ts.
import { sql } from 'drizzle-orm';
import { hashPassword } from '../../lib/password-hasher.ts';
import { createDb } from '../client.ts';
import { createSupabaseUploader, uploadSeedImages } from './images.ts';
import { runSeed } from './run-seed.ts';
import { resolveSeedConfig } from './seed-config.ts';

const config = resolveSeedConfig(process.env);
const { storage } = config;

for (const notice of config.notices) console.warn(notice);
console.log(`Seed sobre ${config.targetLabel}: se vacían todas las tablas.`);
if (storage) console.log(`Las fotos se suben a ${storage.supabaseUrl} (bucket ${storage.bucket}).`);

const db = createDb(config.databaseUrl);
try {
  // Un hash por contraseña: todas las cuentas de demo comparten el suyo.
  const [demo, admin] = await Promise.all([
    hashPassword(config.demoPassword),
    hashPassword(config.adminPassword),
  ]);

  // Prueba la conexión antes de subir fotos: con una contraseña mal puesta falla acá, en un
  // segundo, y no después de subir decenas de MB. No escribe nada.
  try {
    await db.execute(sql`select 1`);
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? String(error.code) : 'desconocido';
    throw new Error(
      `No se pudo conectar a ${config.targetLabel} (código ${code}). Revisá el usuario, la ` +
        'contraseña y el puerto de DATABASE_URL: no se subió ni se borró nada.',
      { cause: error },
    );
  }

  const { counts } = await runSeed(db, {
    now: new Date(),
    passwordHashes: { demo, admin },
    // Antes de vaciar la base: si falta un archivo, no se borra nada.
    beforeLoad: storage
      ? async (data) => {
          const result = await uploadSeedImages(data.images, {
            uploader: createSupabaseUploader(storage),
            onProgress: (done, total) => {
              if (done % 50 === 0 || done === total)
                console.log(`  fotos subidas: ${done}/${total}`);
            },
          });
          console.log(
            `Fotos subidas: ${result.uploaded} (${(result.bytes / 1_048_576).toFixed(1)} MB).`,
          );
        }
      : undefined,
  });

  console.log('Seed listo, y las reglas verificadas:');
  for (const [name, count] of Object.entries(counts)) console.log(`  ${name}: ${count}`);
} finally {
  await db.$client.end();
}
