import { timestamp, uuid } from "drizzle-orm/pg-core";

// Helpers de columnas comunes. Los ids se declaran como columna y la PK va con nombre
// explícito en la configuración de cada tabla (pk_<tabla>).
export const id = () => uuid().notNull().defaultRandom();
export const timestamptz = () => timestamp({ withTimezone: true });
export const createdAt = () => timestamptz().notNull().defaultNow();
export const updatedAt = () => timestamptz().notNull().defaultNow();
