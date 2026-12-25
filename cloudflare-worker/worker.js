/**
 * Cloudflare Worker + D1 API для игрового хаба NEXUS PLAY.
 *
 * Что нужно настроить в Cloudflare Dashboard (Settings):
 * 1) Variables and Secrets -> + Add -> Type: Secret:
 *    - TELEGRAM_BOT_TOKEN (токен бота от @BotFather)
 * 2) Bindings -> + Add -> D1 database (или в wrangler.jsonc):
 *    - Variable name: DB
 *
 * Никаких Firebase-ключей или JSON-файлов больше не нужно.
 * Все начисления монет, XP, покупки, античит и лидерборд выполняются на сервере.
 */

import { DurakLobby } from './durakLobby.js';

export { DurakLobby };

const ALLOWED_ORIGINS = new Set([
  'https://gamehubtg-orinao-icjnvsl-e-pkwnd.karpenkoov32.workers.dev',
  'https://durakonlinehub-s-e-gsdhrk-r-dh-so-ekg-vn.karpenkoov32.workers.dev',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

const ONLINE_WINDOW_MS = 120000; // 2 минуты с последнего heartbeat/старта

const MAX_BODY_BYTES = 24576;
const MAX_GAME_SAVE_BYTES = 16384;
const MAX_STAKE_COINS = 1000;
const MAX_INIT_DATA_AGE_SEC = 86400; // 24 часа
const MAX_FUTURE_SKEW_SEC = 300; // 5 минут
const ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

const DAILY_REWARDS = [
  { day: 1, coins: 80, xp: 40 },
  { day: 2, coins: 120, xp: 60 },
  { day: 3, coins: 180, xp: 90 },
  { day: 4, coins: 240, xp: 120 },
  { day: 5, coins: 320, xp: 160 },
  { day: 6, coins: 420, xp: 200 },
  { day: 7, coins: 650, xp: 350 },
];

const GAMES_CATALOG = {
  neighbor: { maxScorePerSec: 120, rewardPer100: 14 },
  g2048: { maxScorePerSec: 85, rewardPer100: 10 },
  neon_runner: { maxScorePerSec: 150, rewardPer100: 12 },
  hexa_merge: { maxScorePerSec: 95, rewardPer100: 11 },
  orbit_drop: { maxScorePerSec: 110, rewardPer100: 10 },
  shadow_cards: { maxScorePerSec: 70, rewardPer100: 15 },
};

const SHOP_CATALOG = {
  skin_classic_sneak: { title: 'Классик-хулиган', slot: 'neighbor_skin', priceCoins: 0, consumable: false },
  skin_night_electric: { title: 'Ночной курьер', slot: 'neighbor_skin', priceCoins: 450, consumable: false },
  skin_cobalt_agent: { title: 'Агент Кобальт', slot: 'neighbor_skin', priceCoins: 950, consumable: false },
  skin_golden_prankster: { title: 'Золотой маэстро', slot: 'neighbor_skin', priceStars: 120, consumable: false },
  frame_graphite: { title: 'Графит', slot: 'hub_frame', priceCoins: 0, consumable: false, frameClass: 'hub-frame-default' },
  frame_electric_cyan: { title: 'Импульс', slot: 'hub_frame', priceCoins: 300, consumable: false, frameClass: 'hub-frame-cyan' },
  frame_cobalt_arc: { title: 'Кобальт Дуга', slot: 'hub_frame', priceCoins: 720, consumable: false, frameClass: 'hub-frame-cobalt' },
  frame_gold_crest: { title: 'Золотой гребень', slot: 'hub_frame', priceCoins: 1500, consumable: false, frameClass: 'hub-frame-gold' },
  frame_apex_prism: { title: 'Призма Апекс', slot: 'hub_frame', priceStars: 95, consumable: false, frameClass: 'hub-frame-apex' },
  cons_coin_x2: { title: 'Удвоитель монет ×2', slot: 'consumable', priceCoins: 180, consumable: true },
  cons_xp_boost: { title: 'Буст опыта +50%', slot: 'consumable', priceCoins: 150, consumable: true },
  cons_prank_kit: { title: 'Набор ловушек', slot: 'consumable', priceCoins: 260, consumable: true },
  stars_pack_starter: { title: 'Стартовый сейф', slot: 'stars_pack', priceStars: 50, grantCoins: 800, grantXp: 150, consumable: true },
  stars_pack_pro: { title: 'Кейс игрока', slot: 'stars_pack', priceStars: 110, grantCoins: 2200, grantXp: 400, consumable: true },
  stars_pack_gold: { title: 'Золотой резерв', slot: 'stars_pack', priceStars: 240, grantCoins: 5500, grantXp: 1000, consumable: true },
};

const FRAME_CLASS_MAP = {
  frame_graphite: 'hub-frame-default',
  frame_electric_cyan: 'hub-frame-cyan',
  frame_cobalt_arc: 'hub-frame-cobalt',
  frame_gold_crest: 'hub-frame-gold',
  frame_apex_prism: 'hub-frame-apex',
};

const ACHIEVEMENTS_CATALOG = {
  hub_first_win: { title: 'Первая победа', gameId: 'hub', rewardCoins: 100, rewardXp: 60 },
  hub_anticheat_guard: { title: 'Взлом не пройдет', gameId: 'hub', rewardCoins: 75, rewardXp: 45 },
  hub_style_icon: { title: 'Свой стиль', gameId: 'hub', rewardCoins: 120, rewardXp: 70 },
  hub_daily_fan: { title: 'Ежедневный визит', gameId: 'hub', rewardCoins: 60, rewardXp: 35 },
  neighbor_first_prank: { title: 'Мастер розыгрышей', gameId: 'neighbor', rewardCoins: 200, rewardXp: 120 },
  g2048_gold_tile: { title: 'Золотая плитка', gameId: 'g2048', rewardCoins: 250, rewardXp: 150 },
};

const encoder = new TextEncoder();
let schemaReady = false;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    telegram_id INTEGER PRIMARY KEY,
    first_name TEXT NOT NULL DEFAULT 'Игрок',
    username TEXT NOT NULL DEFAULT 'player',
    avatar_url TEXT NOT NULL DEFAULT '',
    coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
    stars INTEGER NOT NULL DEFAULT 0 CHECK (stars >= 0),
    level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
    xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
    games_played INTEGER NOT NULL DEFAULT 0 CHECK (games_played >= 0),
    games_won INTEGER NOT NULL DEFAULT 0 CHECK (games_won >= 0),
    total_coins_earned INTEGER NOT NULL DEFAULT 0 CHECK (total_coins_earned >= 0),
    streak_days INTEGER NOT NULL DEFAULT 0 CHECK (streak_days >= 0),
    referrals_count INTEGER NOT NULL DEFAULT 0 CHECK (referrals_count >= 0),
    referral_code TEXT NOT NULL,
    best_neighbor INTEGER NOT NULL DEFAULT 0 CHECK (best_neighbor >= 0),
    best_g2048 INTEGER NOT NULL DEFAULT 0 CHECK (best_g2048 >= 0),
    sound_enabled INTEGER NOT NULL DEFAULT 1,
    haptics_enabled INTEGER NOT NULL DEFAULT 1,
    equipped_frame TEXT NOT NULL DEFAULT 'frame_graphite',
    equipped_neighbor_skin TEXT NOT NULL DEFAULT 'skin_classic_sneak',
    daily_current_day INTEGER NOT NULL DEFAULT 1 CHECK (daily_current_day BETWEEN 1 AND 7),
    daily_last_claim_date TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS inventory (
    telegram_id INTEGER NOT NULL,
    item_id TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    acquired_at TEXT NOT NULL,
    PRIMARY KEY (telegram_id, item_id)
  )`,
  `CREATE TABLE IF NOT EXISTS achievements (
    telegram_id INTEGER NOT NULL,
    achievement_id TEXT NOT NULL,
    source_game_id TEXT NOT NULL DEFAULT 'hub',
    unlocked_at TEXT NOT NULL,
    PRIMARY KEY (telegram_id, achievement_id)
  )`,
  `CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    telegram_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    amount_coins INTEGER NOT NULL DEFAULT 0,
    amount_stars INTEGER NOT NULL DEFAULT 0,
    item_id TEXT,
    game_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS game_sessions (
    session_token TEXT PRIMARY KEY,
    telegram_id INTEGER NOT NULL,
    game_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    last_heartbeat_at INTEGER NOT NULL,
    heartbeat_count INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    score INTEGER NOT NULL DEFAULT 0,
    result TEXT,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    reject_reason TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS game_links (
    telegram_id INTEGER NOT NULL,
    game_id TEXT NOT NULL,
    title TEXT NOT NULL,
    genre TEXT NOT NULL DEFAULT 'arcade',
    entry_url TEXT NOT NULL,
    is_custom INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (telegram_id, game_id)
  )`,
  `CREATE TABLE IF NOT EXISTS catalog_games (
    game_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    genre TEXT NOT NULL DEFAULT 'arcade',
    entry_url TEXT NOT NULL,
    cover_url TEXT NOT NULL DEFAULT '',
    is_custom INTEGER NOT NULL DEFAULT 1,
    created_by INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS game_saves (
    telegram_id INTEGER NOT NULL,
    game_id TEXT NOT NULL,
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (telegram_id, game_id)
  )`,
  `CREATE TABLE IF NOT EXISTS match_stakes (
    match_id TEXT PRIMARY KEY,
    telegram_id INTEGER NOT NULL,
    game_id TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'bot',
    room_code TEXT,
    stake_coins INTEGER NOT NULL DEFAULT 0 CHECK (stake_coins >= 0),
    pot_coins INTEGER NOT NULL DEFAULT 0 CHECK (pot_coins >= 0),
    status TEXT NOT NULL DEFAULT 'locked',
    outcome TEXT,
    payout_coins INTEGER NOT NULL DEFAULT 0 CHECK (payout_coins >= 0),
    created_at TEXT NOT NULL,
    settled_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_users_xp ON users (xp DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_users_best_neighbor ON users (best_neighbor DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_users_best_g2048 ON users (best_g2048 DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions (telegram_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_catalog_games_created ON catalog_games (created_at ASC)`,
  `CREATE INDEX IF NOT EXISTS idx_match_stakes_user ON match_stakes (telegram_id, created_at DESC)`,
];

async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));
  // Safe additive migration for cover_url on existing D1 tables
  try {
    await db.prepare("ALTER TABLE catalog_games ADD COLUMN cover_url TEXT NOT NULL DEFAULT ''").run();
  } catch {
    // Column already exists
  }
  // One-time migration of legacy per-user game_links into shared catalog_games
  const migrated = await db
    .prepare("SELECT value FROM app_meta WHERE key = 'migrated_game_links_v1'")
    .first();
  if (!migrated) {
    await db.batch([
      db.prepare(
        `INSERT OR IGNORE INTO catalog_games (game_id, title, description, genre, entry_url, is_custom, created_by, created_at, updated_at)
         SELECT game_id, title, '', genre, entry_url, is_custom, telegram_id, created_at, updated_at
         FROM game_links
         WHERE entry_url != ''
         ORDER BY updated_at ASC`,
      ),
      db
        .prepare("INSERT OR REPLACE INTO app_meta (key, value, updated_at) VALUES ('migrated_game_links_v1', '1', ?)")
        .bind(new Date().toISOString()),
    ]);
  }
  schemaReady = true;
}

function isGameAdmin(env, telegramId) {
  const raw = typeof env.ADMIN_TELEGRAM_IDS === 'string' ? env.ADMIN_TELEGRAM_IDS.trim() : '';
  if (!raw) return true;
  const allowed = raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isSafeInteger(n) && n > 0);
  if (allowed.length === 0) return true;
  return allowed.includes(Number(telegramId));
}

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
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Telegram-Init-Data',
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

function sanitizeText(val, max, fallback) {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, max) : fallback;
}

function sanitizeUrl(val) {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().slice(0, 512);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    return isHttps || isLocalHttp ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function sanitizeCoverUrl(val) {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().slice(0, 512);
  if (!trimmed) return '';
  if (trimmed.startsWith('/assets/') && !trimmed.includes('..')) {
    return trimmed;
  }
  return sanitizeUrl(trimmed);
}

function calcLevel(xp) {
  return Math.max(1, Math.floor(Math.max(0, xp) / 600) + 1);
}

function todayUtcKey() {
  return new Date().toISOString().slice(0, 10);
}

function makeId(prefix) {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

async function verifyTelegramInitData(initData, botToken) {
  if (typeof initData !== 'string' || !initData.trim()) {
    return { ok: false, error: 'missing_init_data' };
  }

  const params = new URLSearchParams(initData);
  const hashHex = params.get('hash');
  if (!hashHex || hashHex.length !== 64) {
    return { ok: false, error: 'invalid_hash' };
  }

  const providedHash = hexToBytes(hashHex);
  if (!providedHash) {
    return { ok: false, error: 'invalid_hash_encoding' };
  }

  const authDate = Number(params.get('auth_date'));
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

  let userObj;
  try {
    userObj = JSON.parse(params.get('user') || '');
  } catch {
    return { ok: false, error: 'invalid_user_json' };
  }

  const telegramId = Number(userObj?.id);
  if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
    return { ok: false, error: 'invalid_telegram_id' };
  }

  return {
    ok: true,
    user: {
      id: telegramId,
      firstName: sanitizeText(userObj.first_name, 64, 'Игрок'),
      username: sanitizeText(userObj.username, 64, `player_${telegramId}`),
      avatarUrl: sanitizeUrl(userObj.photo_url),
    },
  };
}

async function readJsonBody(request) {
  const len = Number(request.headers.get('Content-Length') || '0');
  if (len > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'payload_too_large' };
  }
  const text = await request.text();
  if (encoder.encode(text).byteLength > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'payload_too_large' };
  }
  if (!text.trim()) {
    return { ok: true, data: {} };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400, error: 'invalid_json' };
  }
}

async function ensureUser(db, tgUser) {
  const nowIso = new Date().toISOString();
  const existing = await db
    .prepare('SELECT * FROM users WHERE telegram_id = ?')
    .bind(tgUser.id)
    .first();

  if (existing) {
    if (
      existing.first_name !== tgUser.firstName ||
      existing.username !== tgUser.username ||
      (tgUser.avatarUrl && existing.avatar_url !== tgUser.avatarUrl)
    ) {
      await db
        .prepare(
          'UPDATE users SET first_name = ?, username = ?, avatar_url = ?, updated_at = ? WHERE telegram_id = ?',
        )
        .bind(
          tgUser.firstName,
          tgUser.username,
          tgUser.avatarUrl || existing.avatar_url,
          nowIso,
          tgUser.id,
        )
        .run();
    }
    return;
  }

  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO users (
          telegram_id, first_name, username, avatar_url, coins, stars, level, xp,
          games_played, games_won, total_coins_earned, streak_days, referrals_count,
          referral_code, best_neighbor, best_g2048, sound_enabled, haptics_enabled,
          equipped_frame, equipped_neighbor_skin, daily_current_day, daily_last_claim_date,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 0, 0, 1, 0, 0, 0, 0, 0, 0, ?, 0, 0, 1, 1, 'frame_graphite', 'skin_classic_sneak', 1, NULL, ?, ?)`,
      )
      .bind(tgUser.id, tgUser.firstName, tgUser.username, tgUser.avatarUrl, `ref_${tgUser.id}`, nowIso, nowIso),
    db
      .prepare('INSERT OR IGNORE INTO inventory (telegram_id, item_id, quantity, acquired_at) VALUES (?, ?, 1, ?)')
      .bind(tgUser.id, 'frame_graphite', nowIso),
  ]);
}

async function grantAchievementInternal(db, telegramId, achievementId, sourceGameId) {
  const def = ACHIEVEMENTS_CATALOG[achievementId];
  if (!def) return { unlocked: false, error: 'achievement_not_found' };

  const nowIso = new Date().toISOString();
  const inserted = await db
    .prepare(
      'INSERT OR IGNORE INTO achievements (telegram_id, achievement_id, source_game_id, unlocked_at) VALUES (?, ?, ?, ?)',
    )
    .bind(telegramId, achievementId, sourceGameId || def.gameId, nowIso)
    .run();

  if (!inserted.meta || inserted.meta.changes === 0) {
    return { unlocked: false, alreadyUnlocked: true, achievementId };
  }

  const userRow = await db.prepare('SELECT xp FROM users WHERE telegram_id = ?').bind(telegramId).first();
  const nextXp = Number(userRow?.xp || 0) + def.rewardXp;
  const nextLevel = calcLevel(nextXp);

  await db.batch([
    db
      .prepare(
        `UPDATE users
         SET coins = coins + ?, total_coins_earned = total_coins_earned + ?, xp = ?, level = ?, updated_at = ?
         WHERE telegram_id = ?`,
      )
      .bind(def.rewardCoins, def.rewardCoins, nextXp, nextLevel, nowIso, telegramId),
    db
      .prepare(
        `INSERT INTO transactions (id, telegram_id, type, title, amount_coins, amount_stars, game_id, created_at)
         VALUES (?, ?, 'daily_bonus', ?, ?, 0, ?, ?)`,
      )
      .bind(
        makeId('tx'),
        telegramId,
        `Достижение: ${def.title}`,
        def.rewardCoins,
        sourceGameId || def.gameId,
        nowIso,
      ),
  ]);

  return {
    unlocked: true,
    achievementId,
    title: def.title,
    rewardCoins: def.rewardCoins,
    rewardXp: def.rewardXp,
  };
}

async function loadSharedCatalog(db) {
  const cutoffMs = Date.now() - ONLINE_WINDOW_MS;
  const [linksRes, onlineRes] = await Promise.all([
    db
      .prepare('SELECT game_id, title, description, genre, entry_url, cover_url, is_custom FROM catalog_games ORDER BY created_at ASC LIMIT 50')
      .all(),
    db
      .prepare(
        `SELECT game_id, COUNT(DISTINCT telegram_id) AS online_count
         FROM game_sessions
         WHERE status = 'active' AND used = 0 AND last_heartbeat_at >= ?
         GROUP BY game_id`,
      )
      .bind(cutoffMs)
      .all(),
  ]);

  const onlineMap = new Map();
  for (const row of onlineRes.results || []) {
    onlineMap.set(String(row.game_id), Math.max(0, Number(row.online_count || 0)));
  }

  const urlOverrides = {};
  const customGames = [];
  const genreLabels = { stealth: 'Стелс', puzzle: 'Головоломки', arcade: 'Аркады' };

  for (const l of linksRes.results || []) {
    if (l.is_custom) {
      const g = genreLabels[l.genre] ? l.genre : 'arcade';
      const desc = typeof l.description === 'string' && l.description.trim()
        ? l.description.trim()
        : 'Внешняя игра, подключенная в общий каталог хаба.';
      const coverUrl = sanitizeCoverUrl(l.cover_url || '');
      const gameId = String(l.game_id);
      customGames.push({
        game_id: gameId,
        title: String(l.title),
        description: desc,
        genre: g,
        genre_label: genreLabels[g],
        entry_url: String(l.entry_url || ''),
        cover_image: coverUrl || undefined,
        hero_image: coverUrl || undefined,
        version: '1.0.0',
        is_featured: false,
        maintenance: false,
        max_score_per_sec: 150,
        online_count: onlineMap.get(gameId) || 0,
        status: 'active',
        cover_variant: g === 'puzzle' ? 'orbit' : 'shadow',
        reward_per_100_score: 12,
      });
    } else if (l.entry_url) {
      urlOverrides[String(l.game_id)] = String(l.entry_url);
    }
  }

  return { urlOverrides, customGames };
}

async function loadHydrationSnapshot(db, telegramId) {
  const [userRow, invRes, achRes, txRes, catalog] = await Promise.all([
    db.prepare('SELECT * FROM users WHERE telegram_id = ?').bind(telegramId).first(),
    db
      .prepare('SELECT item_id, quantity, acquired_at FROM inventory WHERE telegram_id = ? AND quantity > 0 LIMIT 100')
      .bind(telegramId)
      .all(),
    db
      .prepare('SELECT achievement_id, source_game_id, unlocked_at FROM achievements WHERE telegram_id = ? LIMIT 100')
      .bind(telegramId)
      .all(),
    db
      .prepare(
        'SELECT id, type, title, amount_coins, amount_stars, item_id, game_id, created_at FROM transactions WHERE telegram_id = ? ORDER BY created_at DESC LIMIT 30',
      )
      .bind(telegramId)
      .all(),
    loadSharedCatalog(db),
  ]);

  const { urlOverrides, customGames } = catalog;

  return {
    profilePatch: {
      id: Number(userRow.telegram_id),
      first_name: String(userRow.first_name),
      username: String(userRow.username),
      avatar_url: String(userRow.avatar_url || ''),
      is_telegram_env: true,
      coins: Number(userRow.coins),
      stars: Number(userRow.stars),
      level: Number(userRow.level),
      stats: {
        games_played: Number(userRow.games_played),
        games_won: Number(userRow.games_won),
        total_coins_earned: Number(userRow.total_coins_earned),
        xp: Number(userRow.xp),
        streak_days: Number(userRow.streak_days),
        referrals_count: Number(userRow.referrals_count),
        best_scores: {
          neighbor: Number(userRow.best_neighbor),
          g2048: Number(userRow.best_g2048),
        },
      },
      settings: {
        sound_enabled: Boolean(userRow.sound_enabled),
        haptics_enabled: Boolean(userRow.haptics_enabled),
      },
      referral_code: String(userRow.referral_code),
    },
    equipped: {
      hub_frame: String(userRow.equipped_frame || 'frame_graphite'),
      neighbor_skin: String(userRow.equipped_neighbor_skin || 'skin_classic_sneak'),
    },
    daily: {
      current_day: Number(userRow.daily_current_day || 1),
      last_claim_date: userRow.daily_last_claim_date ? String(userRow.daily_last_claim_date) : null,
    },
    inventory: (invRes.results || []).map((i) => ({
      item_id: String(i.item_id),
      quantity: Number(i.quantity),
      acquired_at: String(i.acquired_at),
    })),
    achievements: (achRes.results || []).map((a) => ({
      achievement_id: String(a.achievement_id),
      source_game_id: String(a.source_game_id || 'hub'),
      unlocked_at: String(a.unlocked_at),
    })),
    transactions: (txRes.results || []).map((t) => ({
      id: String(t.id),
      type: String(t.type),
      title: String(t.title),
      amount_coins: Number(t.amount_coins || 0) || undefined,
      amount_stars: Number(t.amount_stars || 0) || undefined,
      item_id: t.item_id ? String(t.item_id) : undefined,
      game_id: t.game_id ? String(t.game_id) : undefined,
      created_at: String(t.created_at),
    })),
    urlOverrides,
    customGames,
  };
}

async function handleApi(request, env, allowedOrigin) {
  if (!env.DB) {
    return jsonResponse({ error: 'db_not_configured' }, 503, allowedOrigin);
  }

  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const db = env.DB;

  await ensureSchema(db);

  // Public read-only shared game catalog (works even outside Telegram)
  if (method === 'GET' && path === '/api/games') {
    const catalog = await loadSharedCatalog(db);
    return jsonResponse(catalog, 200, allowedOrigin);
  }

  if (!env.TELEGRAM_BOT_TOKEN) {
    return jsonResponse({ error: 'bot_token_not_configured' }, 503, allowedOrigin);
  }

  const initData = request.headers.get('X-Telegram-Init-Data') || '';
  const auth = await verifyTelegramInitData(initData, env.TELEGRAM_BOT_TOKEN);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, 401, allowedOrigin);
  }

  const tgUser = auth.user;
  await ensureUser(db, tgUser);

  // GET /api/me
  if (method === 'GET' && path === '/api/me') {
    const snapshot = await loadHydrationSnapshot(db, tgUser.id);
    return jsonResponse(snapshot, 200, allowedOrigin);
  }

  // PATCH /api/me/settings
  if (method === 'PATCH' && path === '/api/me/settings') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status, allowedOrigin);
    const current = await db
      .prepare('SELECT sound_enabled, haptics_enabled FROM users WHERE telegram_id = ?')
      .bind(tgUser.id)
      .first();
    const sound =
      typeof parsed.data.sound_enabled === 'boolean'
        ? parsed.data.sound_enabled
        : Boolean(current.sound_enabled);
    const haptics =
      typeof parsed.data.haptics_enabled === 'boolean'
        ? parsed.data.haptics_enabled
        : Boolean(current.haptics_enabled);
    await db
      .prepare('UPDATE users SET sound_enabled = ?, haptics_enabled = ?, updated_at = ? WHERE telegram_id = ?')
      .bind(sound ? 1 : 0, haptics ? 1 : 0, new Date().toISOString(), tgUser.id)
      .run();
    return jsonResponse({ ok: true, sound_enabled: sound, haptics_enabled: haptics }, 200, allowedOrigin);
  }

  // POST /api/me/equip
  if (method === 'POST' && path === '/api/me/equip') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status, allowedOrigin);
    const slot = parsed.data.slot;
    const itemId = parsed.data.itemId;
    if (slot !== 'hub_frame' && slot !== 'neighbor_skin') {
      return jsonResponse({ error: 'invalid_slot' }, 400, allowedOrigin);
    }

    const col = slot === 'hub_frame' ? 'equipped_frame' : 'equipped_neighbor_skin';
    const targetId = itemId === null ? (slot === 'hub_frame' ? 'frame_graphite' : 'skin_classic_sneak') : String(itemId || '');
    if (!ID_REGEX.test(targetId)) {
      return jsonResponse({ error: 'invalid_item_id' }, 400, allowedOrigin);
    }

    const owned = await db
      .prepare('SELECT quantity FROM inventory WHERE telegram_id = ? AND item_id = ?')
      .bind(tgUser.id, targetId)
      .first();
    if (!owned || Number(owned.quantity) <= 0) {
      return jsonResponse({ error: 'item_not_owned' }, 403, allowedOrigin);
    }

    await db
      .prepare(`UPDATE users SET ${col} = ?, updated_at = ? WHERE telegram_id = ?`)
      .bind(targetId, new Date().toISOString(), tgUser.id)
      .run();

    if (targetId !== 'frame_graphite' && targetId !== 'skin_classic_sneak') {
      await grantAchievementInternal(db, tgUser.id, 'hub_style_icon', 'hub');
    }
    return jsonResponse(await loadHydrationSnapshot(db, tgUser.id), 200, allowedOrigin);
  }

  // POST /api/me/daily-claim
  if (method === 'POST' && path === '/api/me/daily-claim') {
    const userRow = await db.prepare('SELECT * FROM users WHERE telegram_id = ?').bind(tgUser.id).first();
    const today = todayUtcKey();
    if (userRow.daily_last_claim_date === today) {
      return jsonResponse({ ok: false, error: 'Бонус за сегодня уже получен' }, 409, allowedOrigin);
    }
    const day = Number(userRow.daily_current_day || 1);
    const reward = DAILY_REWARDS[(day - 1) % DAILY_REWARDS.length];
    const nextDay = (day % DAILY_REWARDS.length) + 1;
    const nextXp = Number(userRow.xp) + reward.xp;
    const nextLevel = calcLevel(nextXp);
    const nextStreak = Math.max(Number(userRow.streak_days) + 1, day);
    const nowIso = new Date().toISOString();

    const claim = await db
      .prepare(
        `UPDATE users
         SET coins = coins + ?, total_coins_earned = total_coins_earned + ?, xp = ?, level = ?,
             streak_days = ?, daily_current_day = ?, daily_last_claim_date = ?, updated_at = ?
         WHERE telegram_id = ? AND (daily_last_claim_date IS NULL OR daily_last_claim_date != ?)`,
      )
      .bind(reward.coins, reward.coins, nextXp, nextLevel, nextStreak, nextDay, today, nowIso, tgUser.id, today)
      .run();

    if (!claim.meta || claim.meta.changes === 0) {
      return jsonResponse({ ok: false, error: 'Бонус за сегодня уже получен' }, 409, allowedOrigin);
    }

    await db
      .prepare(
        `INSERT INTO transactions (id, telegram_id, type, title, amount_coins, amount_stars, created_at)
         VALUES (?, ?, 'daily_bonus', ?, ?, 0, ?)`,
      )
      .bind(makeId('tx'), tgUser.id, `Ежедневный бонус · День ${reward.day}`, reward.coins, nowIso)
      .run();

    await grantAchievementInternal(db, tgUser.id, 'hub_daily_fan', 'hub');
    return jsonResponse(
      { ok: true, reward, snapshot: await loadHydrationSnapshot(db, tgUser.id) },
      200,
      allowedOrigin,
    );
  }

  // POST /api/shop/buy (coins)
  if (method === 'POST' && path === '/api/shop/buy') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status, allowedOrigin);
    const itemId = String(parsed.data.itemId || '');
    const item = SHOP_CATALOG[itemId];
    if (!item || typeof item.priceCoins !== 'number') {
      return jsonResponse({ ok: false, error: 'Товар недоступен за монеты' }, 404, allowedOrigin);
    }

    const existing = await db
      .prepare('SELECT quantity FROM inventory WHERE telegram_id = ? AND item_id = ?')
      .bind(tgUser.id, itemId)
      .first();
    if (existing && Number(existing.quantity) > 0 && !item.consumable) {
      return jsonResponse({ ok: false, error: 'Этот предмет уже в коллекции' }, 409, allowedOrigin);
    }

    const nowIso = new Date().toISOString();
    const debit = await db
      .prepare('UPDATE users SET coins = coins - ?, updated_at = ? WHERE telegram_id = ? AND coins >= ?')
      .bind(item.priceCoins, nowIso, tgUser.id, item.priceCoins)
      .run();

    if (!debit.meta || debit.meta.changes === 0) {
      return jsonResponse({ ok: false, error: 'Недостаточно монет' }, 409, allowedOrigin);
    }

    await db.batch([
      db
        .prepare(
          `INSERT INTO inventory (telegram_id, item_id, quantity, acquired_at)
           VALUES (?, ?, 1, ?)
           ON CONFLICT (telegram_id, item_id) DO UPDATE SET quantity = quantity + 1`,
        )
        .bind(tgUser.id, itemId, nowIso),
      db
        .prepare(
          `INSERT INTO transactions (id, telegram_id, type, title, amount_coins, amount_stars, item_id, created_at)
           VALUES (?, ?, 'shop_coins', ?, ?, 0, ?, ?)`,
        )
        .bind(makeId('tx'), tgUser.id, `Покупка: ${item.title}`, -item.priceCoins, itemId, nowIso),
    ]);

    return jsonResponse(
      { ok: true, snapshot: await loadHydrationSnapshot(db, tgUser.id) },
      200,
      allowedOrigin,
    );
  }

  // POST /api/shop/stars (test balance; replace with Telegram Stars invoice webhook before real monetization)
  if (method === 'POST' && path === '/api/shop/stars') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status, allowedOrigin);
    const itemId = String(parsed.data.itemId || '');
    const item = SHOP_CATALOG[itemId];
    if (!item || typeof item.priceStars !== 'number') {
      return jsonResponse({ ok: false, error: 'Товар недоступен за Stars' }, 404, allowedOrigin);
    }

    if (!item.consumable && item.slot !== 'stars_pack') {
      const existing = await db
        .prepare('SELECT quantity FROM inventory WHERE telegram_id = ? AND item_id = ?')
        .bind(tgUser.id, itemId)
        .first();
      if (existing && Number(existing.quantity) > 0) {
        return jsonResponse({ ok: false, error: 'Этот предмет уже куплен' }, 409, allowedOrigin);
      }
    }

    const nowIso = new Date().toISOString();
    const debit = await db
      .prepare('UPDATE users SET stars = stars - ?, updated_at = ? WHERE telegram_id = ? AND stars >= ?')
      .bind(item.priceStars, nowIso, tgUser.id, item.priceStars)
      .run();

    if (!debit.meta || debit.meta.changes === 0) {
      return jsonResponse({ ok: false, error: 'Недостаточно Stars на балансе' }, 409, allowedOrigin);
    }

    const stmts = [];
    if (item.slot === 'stars_pack') {
      const userRow = await db.prepare('SELECT xp FROM users WHERE telegram_id = ?').bind(tgUser.id).first();
      const nextXp = Number(userRow.xp) + Number(item.grantXp || 0);
      stmts.push(
        db
          .prepare(
            'UPDATE users SET coins = coins + ?, total_coins_earned = total_coins_earned + ?, xp = ?, level = ?, updated_at = ? WHERE telegram_id = ?',
          )
          .bind(item.grantCoins || 0, item.grantCoins || 0, nextXp, calcLevel(nextXp), nowIso, tgUser.id),
      );
    } else {
      stmts.push(
        db
          .prepare(
            `INSERT INTO inventory (telegram_id, item_id, quantity, acquired_at)
             VALUES (?, ?, 1, ?)
             ON CONFLICT (telegram_id, item_id) DO UPDATE SET quantity = quantity + 1`,
          )
          .bind(tgUser.id, itemId, nowIso),
      );
    }

    stmts.push(
      db
        .prepare(
          `INSERT INTO transactions (id, telegram_id, type, title, amount_coins, amount_stars, item_id, created_at)
           VALUES (?, ?, 'stars_purchase', ?, ?, ?, ?, ?)`,
        )
        .bind(
          makeId('tx'),
          tgUser.id,
          `Telegram Stars: ${item.title}`,
          item.grantCoins || 0,
          -item.priceStars,
          itemId,
          nowIso,
        ),
    );

    await db.batch(stmts);
    return jsonResponse(
      { ok: true, snapshot: await loadHydrationSnapshot(db, tgUser.id) },
      200,
      allowedOrigin,
    );
  }

  // POST /api/sessions/start
  if (method === 'POST' && path === '/api/sessions/start') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status, allowedOrigin);
    const gameId = String(parsed.data.gameId || '');
    if (!ID_REGEX.test(gameId)) {
      return jsonResponse({ ok: false, error: 'invalid_game_id' }, 400, allowedOrigin);
    }
    const token = makeId(`sess_${gameId}`);
    const nowMs = Date.now();
    await db
      .prepare(
        `INSERT INTO game_sessions (session_token, telegram_id, game_id, started_at, last_heartbeat_at, heartbeat_count, used, status, created_at)
         VALUES (?, ?, ?, ?, ?, 0, 0, 'active', ?)`,
      )
      .bind(token, tgUser.id, gameId, nowMs, nowMs, new Date(nowMs).toISOString())
      .run();
    return jsonResponse({ ok: true, sessionToken: token, startedAt: nowMs }, 200, allowedOrigin);
  }

  // POST /api/sessions/heartbeat
  if (method === 'POST' && path === '/api/sessions/heartbeat') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status, allowedOrigin);
    const token = String(parsed.data.sessionToken || '');
    if (!token) return jsonResponse({ ok: false }, 400, allowedOrigin);
    const nowMs = Date.now();
    const res = await db
      .prepare(
        `UPDATE game_sessions SET last_heartbeat_at = ?, heartbeat_count = heartbeat_count + 1
         WHERE session_token = ? AND telegram_id = ? AND used = 0 AND status = 'active'`,
      )
      .bind(nowMs, token, tgUser.id)
      .run();
    return jsonResponse({ ok: Boolean(res.meta && res.meta.changes > 0), lastHeartbeatAt: nowMs }, 200, allowedOrigin);
  }

  // POST /api/sessions/leave (clears active online presence when player exits game overlay)
  if (method === 'POST' && path === '/api/sessions/leave') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status, allowedOrigin);
    const token = String(parsed.data.sessionToken || '');
    if (!token) return jsonResponse({ ok: false }, 400, allowedOrigin);
    await db
      .prepare(
        `UPDATE game_sessions SET status = 'left', used = 1
         WHERE session_token = ? AND telegram_id = ? AND status = 'active'`,
      )
      .bind(token, tgUser.id)
      .run();
    return jsonResponse({ ok: true }, 200, allowedOrigin);
  }

  // POST /api/sessions/finish
  if (method === 'POST' && path === '/api/sessions/finish') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status, allowedOrigin);
    const token = String(parsed.data.sessionToken || '');
    const resultType = parsed.data.result === 'win' || parsed.data.result === 'loss' ? parsed.data.result : 'abort';
    const cleanScore = Math.max(0, Math.min(10000000, Math.round(Number(parsed.data.score) || 0)));
    const reportedDuration = Math.max(1, Math.round(Number(parsed.data.durationSec) || 1));
    const cheatFlag = Boolean(parsed.data.telemetry && parsed.data.telemetry.cheatFlag === true);

    const session = await db
      .prepare('SELECT * FROM game_sessions WHERE session_token = ? AND telegram_id = ?')
      .bind(token, tgUser.id)
      .first();

    if (!session || Number(session.used) === 1 || session.status !== 'active') {
      return jsonResponse({ accepted: false, rejectReason: 'Сессия не найдена или уже использована' }, 409, allowedOrigin);
    }

    const gameCfg = GAMES_CATALOG[session.game_id] || { maxScorePerSec: 150, rewardPer100: 12 };
    const realElapsedSec = Math.max(1, (Date.now() - Number(session.started_at)) / 1000);
    const effectiveDuration = Math.max(reportedDuration, realElapsedSec);
    const durationValid = reportedDuration >= 1 && reportedDuration <= realElapsedSec + 180;
    const rateValid = cleanScore / effectiveDuration <= gameCfg.maxScorePerSec;
    const passed = durationValid && rateValid && !cheatFlag;

    const nowIso = new Date().toISOString();

    if (!passed) {
      const reason = !durationValid
        ? 'Контроль длительности не пройден'
        : !rateValid
          ? 'Превышен лимит очков/сек'
          : 'Аномалия телеметрии';
      await db.batch([
        db
          .prepare(
            `UPDATE game_sessions SET used = 1, status = 'rejected', score = ?, result = ?, duration_sec = ?, reject_reason = ?
             WHERE session_token = ? AND telegram_id = ? AND used = 0`,
          )
          .bind(cleanScore, resultType, reportedDuration, reason, token, tgUser.id),
        db
          .prepare(
            `INSERT INTO transactions (id, telegram_id, type, title, amount_coins, amount_stars, game_id, created_at)
             VALUES (?, ?, 'anti_cheat_blocked', ?, 0, 0, ?, ?)`,
          )
          .bind(makeId('tx'), tgUser.id, `${session.game_id} · Отклонено античитом`, session.game_id, nowIso),
      ]);
      await grantAchievementInternal(db, tgUser.id, 'hub_anticheat_guard', session.game_id);
      return jsonResponse(
        { accepted: false, rejectReason: reason, snapshot: await loadHydrationSnapshot(db, tgUser.id) },
        200,
        allowedOrigin,
      );
    }

    // Consume session atomically to prevent concurrent replay
    const lock = await db
      .prepare(
        `UPDATE game_sessions SET used = 1, status = ?, score = ?, result = ?, duration_sec = ?
         WHERE session_token = ? AND telegram_id = ? AND used = 0 AND status = 'active'`,
      )
      .bind(resultType === 'abort' ? 'aborted' : 'completed', cleanScore, resultType, reportedDuration, token, tgUser.id)
      .run();
    if (!lock.meta || lock.meta.changes === 0) {
      return jsonResponse({ accepted: false, rejectReason: 'Повторное завершение сессии' }, 409, allowedOrigin);
    }

    let coinMult = 1;
    let xpMult = 1;
    const stmts = [];

    if (resultType !== 'abort') {
      const x2 = await db
        .prepare('SELECT quantity FROM inventory WHERE telegram_id = ? AND item_id = ?')
        .bind(tgUser.id, 'cons_coin_x2')
        .first();
      if (x2 && Number(x2.quantity) > 0) {
        coinMult = 2;
        stmts.push(
          db
            .prepare('UPDATE inventory SET quantity = quantity - 1 WHERE telegram_id = ? AND item_id = ? AND quantity > 0')
            .bind(tgUser.id, 'cons_coin_x2'),
        );
      }
      const xpb = await db
        .prepare('SELECT quantity FROM inventory WHERE telegram_id = ? AND item_id = ?')
        .bind(tgUser.id, 'cons_xp_boost')
        .first();
      if (xpb && Number(xpb.quantity) > 0) {
        xpMult = 1.5;
        stmts.push(
          db
            .prepare('UPDATE inventory SET quantity = quantity - 1 WHERE telegram_id = ? AND item_id = ? AND quantity > 0')
            .bind(tgUser.id, 'cons_xp_boost'),
        );
      }
    }

    const baseCoins =
      resultType === 'win'
        ? Math.max(25, Math.round((cleanScore / 100) * gameCfg.rewardPer100))
        : resultType === 'loss'
          ? Math.max(10, Math.round((cleanScore / 100) * (gameCfg.rewardPer100 * 0.45)))
          : 0;
    const coinsAwarded = Math.round(baseCoins * coinMult);
    const baseXp =
      resultType === 'win'
        ? Math.max(30, Math.round(cleanScore / 18) + 25)
        : resultType === 'loss'
          ? Math.max(12, Math.round(cleanScore / 35) + 10)
          : 0;
    const xpAwarded = Math.round(baseXp * xpMult);

    const userRow = await db.prepare('SELECT xp, best_neighbor, best_g2048 FROM users WHERE telegram_id = ?').bind(tgUser.id).first();
    const nextXp = Number(userRow.xp) + xpAwarded;
    const nextBestNeighbor =
      session.game_id === 'neighbor' ? Math.max(Number(userRow.best_neighbor), cleanScore) : Number(userRow.best_neighbor);
    const nextBestG2048 =
      session.game_id === 'g2048' ? Math.max(Number(userRow.best_g2048), cleanScore) : Number(userRow.best_g2048);

    stmts.push(
      db
        .prepare(
          `UPDATE users
           SET coins = coins + ?, total_coins_earned = total_coins_earned + ?, xp = ?, level = ?,
               games_played = games_played + 1, games_won = games_won + ?,
               best_neighbor = ?, best_g2048 = ?, updated_at = ?
           WHERE telegram_id = ?`,
        )
        .bind(
          coinsAwarded,
          coinsAwarded,
          nextXp,
          calcLevel(nextXp),
          resultType === 'win' ? 1 : 0,
          nextBestNeighbor,
          nextBestG2048,
          nowIso,
          tgUser.id,
        ),
    );

    if (coinsAwarded > 0) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO transactions (id, telegram_id, type, title, amount_coins, amount_stars, game_id, created_at)
             VALUES (?, ?, 'game_reward', ?, ?, 0, ?, ?)`,
          )
          .bind(
            makeId('tx'),
            tgUser.id,
            `${session.game_id} · ${resultType === 'win' ? 'Победа' : 'Партия'}${coinMult > 1 ? ' (×2)' : ''}`,
            coinsAwarded,
            session.game_id,
            nowIso,
          ),
      );
    }

    await db.batch(stmts);
    if (resultType === 'win') {
      await grantAchievementInternal(db, tgUser.id, 'hub_first_win', session.game_id);
    }
    if (session.game_id === 'g2048' && cleanScore >= 1024) {
      await grantAchievementInternal(db, tgUser.id, 'g2048_gold_tile', 'g2048');
    }

    return jsonResponse(
      {
        accepted: true,
        coinsAwarded,
        xpAwarded,
        multiplierApplied: coinMult,
        snapshot: await loadHydrationSnapshot(db, tgUser.id),
      },
      200,
      allowedOrigin,
    );
  }

  // POST /api/achievements/unlock
  if (method === 'POST' && path === '/api/achievements/unlock') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status, allowedOrigin);
    const achievementId = String(parsed.data.achievementId || '');
    const sourceGameId = sanitizeText(parsed.data.sourceGameId, 64, 'hub');
    const res = await grantAchievementInternal(db, tgUser.id, achievementId, sourceGameId);
    return jsonResponse(
      { ...res, snapshot: await loadHydrationSnapshot(db, tgUser.id) },
      res.error ? 404 : 200,
      allowedOrigin,
    );
  }

  // GET /api/leaderboard?scope=global|neighbor|g2048
  if (method === 'GET' && path === '/api/leaderboard') {
    const scope = url.searchParams.get('scope') || 'global';
    const scoreCol =
      scope === 'neighbor' ? 'best_neighbor' : scope === 'g2048' ? 'best_g2048' : 'xp';
    const res = await db
      .prepare(
        `SELECT telegram_id, first_name, username, equipped_frame, ${scoreCol} AS score
         FROM users
         WHERE ${scoreCol} > 0
         ORDER BY ${scoreCol} DESC
         LIMIT 30`,
      )
      .all();

    const entries = (res.results || []).map((row, idx) => ({
      rank: idx + 1,
      user_id: Number(row.telegram_id),
      name: String(row.first_name),
      username: String(row.username),
      frame_class: FRAME_CLASS_MAP[row.equipped_frame] || 'hub-frame-default',
      score: Number(row.score || 0),
      is_current_user: Number(row.telegram_id) === tgUser.id,
    }));

    return jsonResponse({ entries }, 200, allowedOrigin);
  }

  // POST /api/game-links (shared global catalog)
  if (method === 'POST' && path === '/api/game-links') {
    if (!isGameAdmin(env, tgUser.id)) {
      return jsonResponse({ ok: false, error: 'Недостаточно прав для изменения каталога' }, 403, allowedOrigin);
    }
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status, allowedOrigin);
    const gameId = String(parsed.data.gameId || '');
    if (!ID_REGEX.test(gameId)) {
      return jsonResponse({ ok: false, error: 'invalid_game_id' }, 400, allowedOrigin);
    }
    const entryUrl = sanitizeUrl(parsed.data.entryUrl);
    if (parsed.data.entryUrl && !entryUrl) {
      return jsonResponse({ ok: false, error: 'Нужна ссылка https:// (или http://localhost)' }, 400, allowedOrigin);
    }
    const isCustom = Boolean(parsed.data.isCustom);
    if (!entryUrl && !isCustom) {
      await db.batch([
        db.prepare('DELETE FROM catalog_games WHERE game_id = ?').bind(gameId),
        db.prepare('DELETE FROM game_links WHERE game_id = ?').bind(gameId),
      ]);
      const catalog = await loadSharedCatalog(db);
      return jsonResponse({ ok: true, ...catalog }, 200, allowedOrigin);
    }
    const genre = ['stealth', 'puzzle', 'arcade'].includes(parsed.data.genre) ? parsed.data.genre : 'arcade';
    const title = sanitizeText(parsed.data.title, 80, gameId);
    const description = sanitizeText(parsed.data.description, 280, '');
    const coverUrl = sanitizeCoverUrl(parsed.data.coverUrl || '');
    if (parsed.data.coverUrl && !coverUrl) {
      return jsonResponse({ ok: false, error: 'Обложка должна быть ссылкой https:// или /assets/...' }, 400, allowedOrigin);
    }
    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO catalog_games (game_id, title, description, genre, entry_url, cover_url, is_custom, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (game_id) DO UPDATE
         SET title = excluded.title,
             description = excluded.description,
             genre = excluded.genre,
             entry_url = excluded.entry_url,
             cover_url = excluded.cover_url,
             is_custom = excluded.is_custom,
             updated_at = excluded.updated_at`,
      )
      .bind(gameId, title, description, genre, entryUrl, coverUrl, isCustom ? 1 : 0, tgUser.id, nowIso, nowIso)
      .run();
    const catalog = await loadSharedCatalog(db);
    return jsonResponse({ ok: true, ...catalog }, 200, allowedOrigin);
  }

  // DELETE /api/game-links/:gameId (shared global catalog)
  if (method === 'DELETE' && path.startsWith('/api/game-links/')) {
    if (!isGameAdmin(env, tgUser.id)) {
      return jsonResponse({ ok: false, error: 'Недостаточно прав для удаления из каталога' }, 403, allowedOrigin);
    }
    const gameId = path.slice('/api/game-links/'.length);
    if (!ID_REGEX.test(gameId)) {
      return jsonResponse({ ok: false, error: 'invalid_game_id' }, 400, allowedOrigin);
    }
    await db.batch([
      db.prepare('DELETE FROM catalog_games WHERE game_id = ?').bind(gameId),
      db.prepare('DELETE FROM game_links WHERE game_id = ?').bind(gameId),
    ]);
    const catalog = await loadSharedCatalog(db);
    return jsonResponse({ ok: true, ...catalog }, 200, allowedOrigin);
  }

  // GET /api/game-saves/:gameId (private per-user per-game cloud save)
  if (method === 'GET' && path.startsWith('/api/game-saves/')) {
    const gameId = path.slice('/api/game-saves/'.length);
    if (!ID_REGEX.test(gameId)) {
      return jsonResponse({ ok: false, error: 'invalid_game_id' }, 400, allowedOrigin);
    }
    const row = await db
      .prepare('SELECT state_json, updated_at FROM game_saves WHERE telegram_id = ? AND game_id = ?')
      .bind(tgUser.id, gameId)
      .first();
    if (!row) {
      return jsonResponse({ ok: true, gameId, state: null, updatedAt: null }, 200, allowedOrigin);
    }
    let state = null;
    try {
      const parsedState = JSON.parse(String(row.state_json || 'null'));
      if (parsedState && typeof parsedState === 'object' && !Array.isArray(parsedState)) {
        state = parsedState;
      }
    } catch {
      state = null;
    }
    return jsonResponse(
      { ok: true, gameId, state, updatedAt: row.updated_at ? String(row.updated_at) : null },
      200,
      allowedOrigin,
    );
  }

  // PUT /api/game-saves/:gameId (private per-user per-game cloud save)
  if (method === 'PUT' && path.startsWith('/api/game-saves/')) {
    const gameId = path.slice('/api/game-saves/'.length);
    if (!ID_REGEX.test(gameId)) {
      return jsonResponse({ ok: false, error: 'invalid_game_id' }, 400, allowedOrigin);
    }
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, allowedOrigin);
    const state = parsed.data.state;
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      return jsonResponse({ ok: false, error: 'state must be a JSON object' }, 400, allowedOrigin);
    }
    let stateJson;
    try {
      stateJson = JSON.stringify(state);
    } catch {
      return jsonResponse({ ok: false, error: 'invalid_state_json' }, 400, allowedOrigin);
    }
    if (encoder.encode(stateJson).byteLength > MAX_GAME_SAVE_BYTES) {
      return jsonResponse({ ok: false, error: 'state_too_large' }, 413, allowedOrigin);
    }
    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO game_saves (telegram_id, game_id, state_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (telegram_id, game_id) DO UPDATE
         SET state_json = excluded.state_json, updated_at = excluded.updated_at`,
      )
      .bind(tgUser.id, gameId, stateJson, nowIso)
      .run();
    return jsonResponse({ ok: true, gameId, updatedAt: nowIso }, 200, allowedOrigin);
  }

  // POST /api/matches/lock-stake (atomic escrow lock for stake-based games)
  if (method === 'POST' && path === '/api/matches/lock-stake') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, allowedOrigin);
    const gameId = String(parsed.data.gameId || '');
    if (!ID_REGEX.test(gameId)) {
      return jsonResponse({ ok: false, error: 'Некорректный ID игры' }, 400, allowedOrigin);
    }
    const mode = parsed.data.mode === 'pvp' ? 'pvp' : 'bot';
    const roomCode = parsed.data.roomCode ? sanitizeText(String(parsed.data.roomCode), 24, '') : null;
    const rawStake = Number(parsed.data.stakeCoins);
    if (!Number.isSafeInteger(rawStake) || rawStake < 0 || rawStake > MAX_STAKE_COINS) {
      return jsonResponse(
        { ok: false, error: `Ставка должна быть от 0 до ${MAX_STAKE_COINS} монет` },
        400,
        allowedOrigin,
      );
    }

    const matchId = makeId('match');
    const potCoins = rawStake * 2;
    const nowIso = new Date().toISOString();

    if (rawStake > 0) {
      const debit = await db
        .prepare('UPDATE users SET coins = coins - ?, updated_at = ? WHERE telegram_id = ? AND coins >= ?')
        .bind(rawStake, nowIso, tgUser.id, rawStake)
        .run();
      if (!debit.meta || debit.meta.changes === 0) {
        return jsonResponse({ ok: false, error: 'Недостаточно монет для ставки' }, 409, allowedOrigin);
      }

      await db.batch([
        db
          .prepare(
            `INSERT INTO match_stakes (match_id, telegram_id, game_id, mode, room_code, stake_coins, pot_coins, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'locked', ?)`,
          )
          .bind(matchId, tgUser.id, gameId, mode, roomCode, rawStake, potCoins, nowIso),
        db
          .prepare(
            `INSERT INTO transactions (id, telegram_id, type, title, amount_coins, amount_stars, game_id, created_at)
             VALUES (?, ?, 'stake_lock', ?, ?, 0, ?, ?)`,
          )
          .bind(makeId('tx'), tgUser.id, `Ставка (${gameId})`, -rawStake, gameId, nowIso),
      ]);
    } else {
      await db
        .prepare(
          `INSERT INTO match_stakes (match_id, telegram_id, game_id, mode, room_code, stake_coins, pot_coins, status, created_at)
           VALUES (?, ?, ?, ?, ?, 0, 0, 'locked', ?)`,
        )
        .bind(matchId, tgUser.id, gameId, mode, roomCode, nowIso)
        .run();
    }

    const userRow = await db.prepare('SELECT coins FROM users WHERE telegram_id = ?').bind(tgUser.id).first();
    const snapshot = await loadHydrationSnapshot(db, tgUser.id);
    return jsonResponse(
      {
        ok: true,
        matchId,
        stakeCoins: rawStake,
        potCoins,
        newBalance: Number(userRow?.coins || 0),
        snapshot,
      },
      200,
      allowedOrigin,
    );
  }

  // POST /api/matches/settle (atomic payout/refund for a locked match stake)
  if (method === 'POST' && path === '/api/matches/settle') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return jsonResponse({ ok: false, error: parsed.error }, parsed.status, allowedOrigin);
    const matchId = String(parsed.data.matchId || '');
    if (!ID_REGEX.test(matchId)) {
      return jsonResponse({ ok: false, error: 'Некорректный ID матча' }, 400, allowedOrigin);
    }
    const rawOutcome = String(parsed.data.outcome || 'loss');
    const outcome = rawOutcome === 'win' || rawOutcome === 'draw' ? rawOutcome : 'loss';

    const match = await db
      .prepare('SELECT * FROM match_stakes WHERE match_id = ? AND telegram_id = ?')
      .bind(matchId, tgUser.id)
      .first();
    if (!match || match.status !== 'locked') {
      return jsonResponse({ ok: false, error: 'Матч не найден или уже рассчитан' }, 409, allowedOrigin);
    }

    const stakeCoins = Number(match.stake_coins || 0);
    const potCoins = Number(match.pot_coins || 0);
    const payoutCoins = outcome === 'win' ? potCoins : outcome === 'draw' ? stakeCoins : 0;
    const nowIso = new Date().toISOString();

    // Prevent instant win-payout spoofing (< 3 sec since lock)
    const elapsedMs = Date.now() - Date.parse(String(match.created_at || nowIso));
    const safePayout =
      outcome === 'win' && stakeCoins > 0 && Number.isFinite(elapsedMs) && elapsedMs < 3000
        ? stakeCoins
        : payoutCoins;
    const safeOutcome =
      outcome === 'win' && safePayout !== payoutCoins ? 'draw' : outcome;

    const lock = await db
      .prepare(
        `UPDATE match_stakes
         SET status = 'settled', outcome = ?, payout_coins = ?, settled_at = ?
         WHERE match_id = ? AND telegram_id = ? AND status = 'locked'`,
      )
      .bind(safeOutcome, safePayout, nowIso, matchId, tgUser.id)
      .run();
    if (!lock.meta || lock.meta.changes === 0) {
      return jsonResponse({ ok: false, error: 'Повторный расчёт матча' }, 409, allowedOrigin);
    }

    if (safePayout > 0) {
      const txType = safeOutcome === 'win' ? 'stake_payout' : 'stake_refund';
      const txTitle =
        safeOutcome === 'win'
          ? `Выигрыш (${match.game_id})`
          : `Возврат ставки (${match.game_id})`;
      const earnedAdd = safeOutcome === 'win' ? Math.max(0, safePayout - stakeCoins) : 0;
      await db.batch([
        db
          .prepare(
            'UPDATE users SET coins = coins + ?, total_coins_earned = total_coins_earned + ?, updated_at = ? WHERE telegram_id = ?',
          )
          .bind(safePayout, earnedAdd, nowIso, tgUser.id),
        db
          .prepare(
            `INSERT INTO transactions (id, telegram_id, type, title, amount_coins, amount_stars, game_id, created_at)
             VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
          )
          .bind(makeId('tx'), tgUser.id, txType, txTitle, safePayout, match.game_id, nowIso),
      ]);
    }

    const userRow = await db.prepare('SELECT coins FROM users WHERE telegram_id = ?').bind(tgUser.id).first();
    const snapshot = await loadHydrationSnapshot(db, tgUser.id);
    return jsonResponse(
      {
        ok: true,
        matchId,
        outcome: safeOutcome,
        payoutCoins: safePayout,
        newBalance: Number(userRow?.coins || 0),
        snapshot,
      },
      200,
      allowedOrigin,
    );
  }

  return jsonResponse({ error: 'not_found' }, 404, allowedOrigin);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // WebSocket PvP rooms for Durak Online (Cloudflare Durable Object)
    if (url.pathname === '/ws/durak') {
      if (!env.DURAK_LOBBY) {
        return new Response('Durable Object DURAK_LOBBY is not configured', { status: 503 });
      }
      const origin = request.headers.get('Origin');
      if (origin && origin !== url.origin && !ALLOWED_ORIGINS.has(origin)) {
        return new Response('Forbidden Origin', { status: 403 });
      }
      const id = env.DURAK_LOBBY.idFromName('global_durak_lobby_v1');
      const stub = env.DURAK_LOBBY.get(id);
      return stub.fetch(request);
    }

    if (url.pathname.startsWith('/api/')) {
      const origin = request.headers.get('Origin');
      const isPublicCatalogRead = url.pathname === '/api/games' && (request.method === 'GET' || request.method === 'OPTIONS');
      const allowedOrigin = isPublicCatalogRead ? (origin || '*') : resolveAllowedOrigin(request);

      if (request.method === 'OPTIONS') {
        if (!allowedOrigin) {
          return new Response(null, { status: 403 });
        }
        return new Response(null, { status: 204, headers: buildCorsHeaders(allowedOrigin) });
      }

      if (request.headers.get('Origin') && !allowedOrigin) {
        return jsonResponse({ error: 'forbidden_origin' }, 403, null);
      }

      try {
        return await handleApi(request, env, allowedOrigin);
      } catch {
        return jsonResponse({ error: 'internal_error' }, 500, allowedOrigin);
      }
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
