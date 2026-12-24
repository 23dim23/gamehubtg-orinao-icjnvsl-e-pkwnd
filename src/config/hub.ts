export const HUB_DOMAIN = 'gamehubtg-orinao-icjnvsl-e-pkwnd.karpenkoov32.workers.dev';
export const HUB_ORIGIN = `https://${HUB_DOMAIN}`;

export function getApiBase(): string {
  const raw = (import.meta.env.VITE_API_BASE as string | undefined)?.trim() || '';
  if (!raw) return '';
  const clean = raw.replace(/\/+$/, '');
  if (clean.startsWith('/') && !clean.startsWith('//')) {
    return clean;
  }
  try {
    const parsed = new URL(clean);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (isHttps || isLocalHttp) {
      return parsed.origin + parsed.pathname.replace(/\/+$/, '');
    }
  } catch {
    return '';
  }
  return '';
}

export const GAME_HEADERS_SNIPPET = `/*
  Content-Security-Policy: frame-ancestors 'self' ${HUB_ORIGIN} https://web.telegram.org;`;
