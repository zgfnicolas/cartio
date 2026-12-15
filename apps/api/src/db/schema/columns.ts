import { customType, timestamp, uuid } from 'drizzle-orm/pg-core';

// Helpers de columnas comunes. Los ids se declaran como columna y la PK va con nombre
// explícito en la configuración de cada tabla (pk_<tabla>).
export const id = () => uuid().notNull().defaultRandom();
export const timestamptz = () => timestamp({ withTimezone: true });
export const createdAt = () => timestamptz().notNull().defaultNow();
export const updatedAt = () => timestamptz().notNull().defaultNow();

// Texto para la búsqueda por palabras del asistente (#275). Siempre es una columna generada
// (`generatedAlwaysAs`): la base la calcula con `to_tsvector('spanish', f_unaccent(...))`, así
// "milanesa", "milanesas" y "Milanésa" dan el mismo lexema, y nunca se escribe desde la API.
export const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });
