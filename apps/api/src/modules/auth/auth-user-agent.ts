// Traduce el `User-Agent` a navegador y sistema para la lista de sesiones (#382). Es una
// aproximación para que la persona reconozca su dispositivo, no sirve para decidir permisos.

type Pattern = readonly [RegExp, string];

// El orden importa: Edge, Opera y Samsung Internet también dicen "Chrome", y Chrome dice "Safari".
const BROWSERS: readonly Pattern[] = [
  [/Edg(?:e|A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Version\/[\d.]+.*Safari\//, 'Safari'],
];

// Android dice "Linux" y los iPhone dicen "like Mac OS X": van antes.
const SYSTEMS: readonly Pattern[] = [
  [/Android/, 'Android'],
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

const match = (patterns: readonly Pattern[], userAgent: string): string | null =>
  patterns.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null;

export function describeUserAgent(userAgent: string | null): {
  browser: string | null;
  os: string | null;
} {
  if (!userAgent) return { browser: null, os: null };
  return { browser: match(BROWSERS, userAgent), os: match(SYSTEMS, userAgent) };
}

/** "Chrome en Android", solo el navegador, solo el sistema o `null` si no se reconoce nada (#433). */
export function describeDevice(userAgent: string | null): string | null {
  const { browser, os } = describeUserAgent(userAgent);
  return browser && os ? `${browser} en ${os}` : (browser ?? os);
}
