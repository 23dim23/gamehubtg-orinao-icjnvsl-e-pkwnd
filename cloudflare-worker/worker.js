/**
 * Cloudflare Worker для NEXUS PLAY:
 * - Проверяет подпись Telegram WebApp initData (HMAC-SHA256)
 * - Выпускает Firebase Custom Token (RS256) с uid = "tg_<telegram_id>"
 * - Отдает статический фронтенд из env.ASSETS для всех остальных маршрутов
 *
 * Секреты (добавить в Cloudflare Dashboard -> Settings -> Variables and Secrets, тип Secret):
 * 1) TELEGRAM_BOT_TOKEN — токен бота от @BotFather
 * 2) FIREBASE_SERVICE_ACCOUNT_JSON — содержимое JSON-ключа сервисного аккаунта из Firebase Console
 */

const ALLOWED_ORIGINS = new Set([
  'https://gamehubtg-orinao-icjnvsl-e-pkwnd.karpenkoov32.workers.dev',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

const MAX_BODY_BYTES = 16384;
const MAX_INIT_DATA_AGE_SEC = 86400; // 24 часа
const MAX_FUTURE_SKEW_SEC = 300; // 5 минут

const encoder = new TextEncoder();

function resolveAllowedOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  const reqOrigin = new URL(request.url).origin;
  if (origin === reqOrigin || ALLOWED_ORIGINS.has(origin)) {
    return origin;
  }
  return null;
}

function buildCorsHeaders(allowedOrigin) {
  const headers = {
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }
  return headers;
}

function jsonResponse(body, status, allowedOrigin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...buildCorsHeaders(allowedOrigin),
    },
  });
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function base64UrlEncode(input) {
  const bytes = input instanceof Uint8Array ? input : encoder.encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToArrayBuffer(pem) {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function hmacSha256Raw(keyBytes, message) {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
  return new Uint8Array(sig);
}

async function verifyTelegramInitData(initData, botToken) {
  if (typeof initData !== 'string' || !initData.trim()) {
    return { ok: false, error: 'empty_init_data' };
  }

  const params = new URLSearchParams(initData);
  const hashHex = params.get('hash');
  if (!hashHex || hashHex.length !== 64) {
    return { ok: false, error: 'missing_or_invalid_hash' };
  }

  const providedHash = hexToBytes(hashHex);
  if (!providedHash) {
    return { ok: false, error: 'invalid_hash_encoding' };
  }

  const authDateRaw = params.get('auth_date');
  const authDate = Number(authDateRaw);
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !Number.isSafeInteger(authDate) ||
    authDate <= 0 ||
    nowSec - authDate > MAX_INIT_DATA_AGE_SEC ||
    authDate - nowSec > MAX_FUTURE_SKEW_SEC
  ) {
    return { ok: false, error: 'expired_init_data' };
  }

  const pairs = [];
  for (const [key, value] of params.entries()) {
    if (key === 'hash') continue;
    pairs.push([key, value]);
  }
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = await hmacSha256Raw(encoder.encode('WebAppData'), botToken);
  const computedHash = await hmacSha256Raw(secretKey, dataCheckString);

  if (!constantTimeEqual(computedHash, providedHash)) {
    return { ok: false, error: 'bad_signature' };
  }

  const userRaw = params.get('user');
  if (!userRaw) {
    return { ok: false, error: 'missing_user' };
  }

  let userObj;
  try {
    userObj = JSON.parse(userRaw);
  } catch {
    return { ok: false, error: 'invalid_user_json' };
  }

  const telegramId = Number(userObj?.id);
  if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
    return { ok: false, error: 'invalid_telegram_id' };
  }

  return {
    ok: true,
    telegramId,
    hashPreview: bytesToHex(computedHash).slice(0, 6),
  };
}

async function createFirebaseCustomToken(serviceAccountJson, telegramId) {
  const sa = JSON.parse(serviceAccountJson);
  if (!sa?.client_email || !sa?.private_key) {
    throw new Error('invalid_service_account');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const uid = `tg_${telegramId}`;

  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: sa.client_email,
    sub: sa.client_email,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: nowSec,
    exp: nowSec + 3600,
    uid,
    claims: {
      provider: 'telegram',
      telegram_id: telegramId,
    },
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const privateKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    encoder.encode(signingInput),
  );

  return {
    uid,
    customToken: `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`,
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/auth/telegram') {
      const allowedOrigin = resolveAllowedOrigin(request);

      if (request.method === 'OPTIONS') {
        if (!allowedOrigin) {
          return new Response(null, { status: 403 });
        }
        return new Response(null, { status: 204, headers: buildCorsHeaders(allowedOrigin) });
      }

      if (request.method !== 'POST') {
        return jsonResponse({ error: 'method_not_allowed' }, 405, allowedOrigin);
      }

      if (request.headers.get('Origin') && !allowedOrigin) {
        return jsonResponse({ error: 'forbidden_origin' }, 403, null);
      }

      if (!env.TELEGRAM_BOT_TOKEN || !env.FIREBASE_SERVICE_ACCOUNT_JSON) {
        return jsonResponse({ error: 'server_not_configured' }, 503, allowedOrigin);
      }

      const contentLength = Number(request.headers.get('Content-Length') || '0');
      if (contentLength > MAX_BODY_BYTES) {
        return jsonResponse({ error: 'payload_too_large' }, 413, allowedOrigin);
      }

      let bodyText;
      try {
        bodyText = await request.text();
      } catch {
        return jsonResponse({ error: 'invalid_body' }, 400, allowedOrigin);
      }

      if (encoder.encode(bodyText).byteLength > MAX_BODY_BYTES) {
        return jsonResponse({ error: 'payload_too_large' }, 413, allowedOrigin);
      }

      let parsed;
      try {
        parsed = JSON.parse(bodyText);
      } catch {
        return jsonResponse({ error: 'invalid_json' }, 400, allowedOrigin);
      }

      const verification = await verifyTelegramInitData(parsed?.initData, env.TELEGRAM_BOT_TOKEN);
      if (!verification.ok) {
        return jsonResponse({ error: verification.error }, 401, allowedOrigin);
      }

      try {
        const { uid, customToken } = await createFirebaseCustomToken(
          env.FIREBASE_SERVICE_ACCOUNT_JSON,
          verification.telegramId,
        );
        return jsonResponse({ customToken, uid }, 200, allowedOrigin);
      } catch {
        return jsonResponse({ error: 'token_generation_failed' }, 500, allowedOrigin);
      }
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
