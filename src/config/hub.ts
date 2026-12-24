export const HUB_DOMAIN = 'gamehubtg-orinao-icjnvsl-e-pkwnd.karpenkoov32.workers.dev';
export const HUB_ORIGIN = `https://${HUB_DOMAIN}`;

export function buildTelegramCloudUid(telegramId: number): string {
  const safeNumeric = Math.max(0, Math.floor(Number(telegramId) || 0));
  return `tg_${safeNumeric}`;
}

export function getTelegramAuthEndpoint(): string | null {
  const raw = (import.meta.env.VITE_AUTH_ENDPOINT as string | undefined)?.trim() || '/api/auth/telegram';
  if (!raw) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  try {
    const parsed = new URL(raw);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (isHttps || isLocalHttp) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export const GAME_HEADERS_SNIPPET = `/*
  Content-Security-Policy: frame-ancestors 'self' ${HUB_ORIGIN} https://web.telegram.org;`;
