import { REDACTION_VERSION, redact } from '@cartio/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { menuItems, merchants } from '../../db/schema/index.ts';

type Reader = Pick<Db, 'select'>;

// Nombres del catálogo que no son datos personales aunque parezcan un nombre propio
// ("Café Martín", "Milanesa Napolitana"): el comercio y sus platos vigentes (RN-42, #322).
export async function loadRedactionExceptions(
  reader: Reader,
  merchantId: string,
): Promise<string[]> {
  const [merchantRows, dishRows] = await Promise.all([
    reader.select({ name: merchants.name }).from(merchants).where(eq(merchants.id, merchantId)),
    reader
      .select({ name: menuItems.name })
      .from(menuItems)
      .where(and(eq(menuItems.merchantId, merchantId), isNull(menuItems.archivedAt))),
  ]);
  return [...merchantRows, ...dishRows].map((row) => row.name);
}

/** Texto anonimizado, o null si no hay texto. */
export function redactText(text: string | null, exceptions: readonly string[]): string | null {
  return text === null ? null : redact(text, { exceptions }).text;
}

export { REDACTION_VERSION };
