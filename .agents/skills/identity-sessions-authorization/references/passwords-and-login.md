# Contraseñas y login

## Política (NIST SP 800-63B-4)
| Regla | Valor |
|---|---|
| Longitud mínima | 15 si la contraseña es el único factor (el caso de Cartio hoy); 8 si siempre va con MFA |
| Longitud máxima | Aceptar al menos 64 caracteres (Unicode y espacios), sin truncar |
| Composición | Ninguna regla de mayúsculas, números o símbolos |
| Lista de bloqueo | Rechazar las comunes, las del contexto ("cartio", el propio email) y las filtradas |
| Cambio periódico | Nunca por calendario; solo ante sospecha de compromiso |
| Ayudas | Permitir pegar y gestores de contraseñas; mostrar/ocultar; sin pistas ni preguntas de seguridad |
| Intentos | Rate limit y throttling progresivo, sin bloqueos permanentes que habiliten un DoS |

El mínimo es una decisión de producto. Si `docs/business_rules.md` ya define uno, manda ese. Si no define ninguno, preguntá antes de fijarlo y documentalo como regla.

```ts
// packages/shared — el mismo esquema en el formulario y en la API
export const PasswordSchema = z.string().min(15, 'Usá al menos 15 caracteres').max(256);
```

## Contraseñas filtradas (k-anonymity, gratis)
```ts
// Solo viajan los primeros 5 caracteres del SHA-1; la contraseña nunca sale del servidor
import { createHash } from 'node:crypto';

export async function isFiltered(password: string, signal?: AbortSignal): Promise<boolean> {
  const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
  const [prefix, suffix] = [sha1.slice(0, 5), sha1.slice(5)];
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true' },
      signal: signal ?? AbortSignal.timeout(2_000),
    });
    if (!res.ok) return false; // degradar: no bloquear el registro si el servicio no responde
    return (await res.text()).split('\n').some((l) => l.startsWith(suffix) && !l.trimEnd().endsWith(':0'));
  } catch {
    return false; // decisión explícita: es una ayuda, no un control de acceso
  }
}
```

## Hashing
- `argon2` en modo argon2id, async (no bloquea el event loop). Parámetros mínimos de OWASP: `memoryCost: 19456` (19 MiB), `timeCost: 2`, `parallelism: 1`. Subilos si la instancia lo aguanta y medí la latencia del login.
- Al loguear, si el hash fue creado con parámetros viejos (`argon2.needsRehash`), re-hashear y guardar.
- El hash nunca sale de la API ni de los logs (`docs/data_model.md`).

## Login
```ts
// auth.service.ts (extracto)
const HASH_FAKE = await argon2.hash('contraseña-ficticia-para-igualar-tiempos');

export async function login(email: Email, password: string, meta: CustomerMeta) {
  const user = await deps.repo.findByEmail(email);
  const ok = await argon2.verify(user?.passwordHash ?? HASH_FAKE, password); // tiempo homogéneo
  if (!user || !ok) throw new UnauthenticatedError('Email o contraseña incorrectos'); // mensaje único
  return deps.sessions.create(user, meta); // access + refresh (ver tokens-and-sessions.md)
}
```
- Un mismo mensaje y un tiempo parecido exista o no la cuenta.
- `loginLimiter` (`express-backend-engineering`): 5 intentos fallidos cada 15 minutos **por cuenta y por IP** (RNF-08), sin contar los exitosos. El límite por cuenta también se aplica a emails que no existen.
- Ante muchas cuentas distintas fallando desde la misma red (credential stuffing): log de seguridad y un límite por IP más estricto.
- Si el email no está verificado, el login funciona (RN-22: puede navegar) y el token incluye `emailVerified`. Las acciones que lo exigen lo chequean en el servidor.
