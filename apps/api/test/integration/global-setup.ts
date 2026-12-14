import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { GenericContainer } from 'testcontainers';
import { createDb } from '../../src/db/client.ts';

const apiDirectory = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
const repositoryDirectory = resolve(apiDirectory, '../..');

export default async function setup(project: { provide: (key: string, value: string) => void }) {
  const image = await GenericContainer.fromDockerfile(
    resolve(repositoryDirectory, 'docker/db'),
  ).build('cartio-api-integration-test', { deleteOnExit: false });
  const container = await image
    .withEnvironment({
      POSTGRES_USER: 'cartio_test',
      POSTGRES_PASSWORD: 'cartio_test',
      POSTGRES_DB: 'cartio_test',
    })
    .withExposedPorts(5432)
    .withStartupTimeout(120_000)
    .start();

  const databaseUrl = `postgresql://cartio_test:cartio_test@${container.getHost()}:${container.getMappedPort(5432)}/cartio_test`;
  const migrationDb = createDb(databaseUrl);

  try {
    await migrate(migrationDb, { migrationsFolder: resolve(apiDirectory, 'drizzle') });
  } catch (error) {
    await migrationDb.$client.end();
    await container.stop();
    throw error;
  }
  await migrationDb.$client.end();

  project.provide('databaseUrl', databaseUrl);

  return async () => {
    await container.stop();
  };
}
