// IP del cliente para los Server Actions (#302). Solo de servidor: lee los headers del pedido.
// Los límites por IP de la API (RNF-08) tienen que ver la de la persona, no la de Vercel.

import { isIP } from 'node:net';

import { headers } from 'next/headers';

/**
 * IP del cliente tal como la ve Vercel (primer valor de `x-forwarded-for`, que Vercel pisa en el
 * borde); sin ella la API vería la del servidor. Solo se reenvía si es una IP válida.
 */
export async function clientIp(): Promise<string | undefined> {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded && isIP(forwarded) ? forwarded : undefined;
}
