import { eq, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { menuItems, merchants } from '../../db/schema/index.ts';

// Nombres del catálogo vigente: el anonimizador los toma como excepciones para no tachar
// "Café Martín" o "Milanesa Napolitana" en una pregunta como si fueran personas (RN-42, #322).
export function createAssistantCatalogNamesRepository(db: Db) {
  return {
    async listNames(): Promise<string[]> {
      const [merchantRows, dishRows] = await Promise.all([
        db.select({ name: merchants.name }).from(merchants).where(eq(merchants.active, true)),
        db.select({ name: menuItems.name }).from(menuItems).where(isNull(menuItems.archivedAt)),
      ]);
      return [...new Set([...merchantRows, ...dishRows].map((row) => row.name))];
    },
  };
}

export type AssistantCatalogNamesRepository = ReturnType<
  typeof createAssistantCatalogNamesRepository
>;
