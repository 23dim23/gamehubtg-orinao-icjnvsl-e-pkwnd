-- Схема базы данных Cloudflare D1 (SQLite) для игрового хаба NEXUS PLAY.
-- Worker создаёт эти таблицы автоматически при первом запросе,
-- но файл также можно применить вручную через `wrangler d1 execute`.

CREATE TABLE IF NOT EXISTS users (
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
);

CREATE TABLE IF NOT EXISTS inventory (
  telegram_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  acquired_at TEXT NOT NULL,
  PRIMARY KEY (telegram_id, item_id),
  FOREIGN KEY (telegram_id) REFERENCES users (telegram_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS achievements (
  telegram_id INTEGER NOT NULL,
  achievement_id TEXT NOT NULL,
  source_game_id TEXT NOT NULL DEFAULT 'hub',
  unlocked_at TEXT NOT NULL,
  PRIMARY KEY (telegram_id, achievement_id),
  FOREIGN KEY (telegram_id) REFERENCES users (telegram_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  telegram_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  amount_coins INTEGER NOT NULL DEFAULT 0,
  amount_stars INTEGER NOT NULL DEFAULT 0,
  item_id TEXT,
  game_id TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (telegram_id) REFERENCES users (telegram_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS game_sessions (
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
  created_at TEXT NOT NULL,
  FOREIGN KEY (telegram_id) REFERENCES users (telegram_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS game_links (
  telegram_id INTEGER NOT NULL,
  game_id TEXT NOT NULL,
  title TEXT NOT NULL,
  genre TEXT NOT NULL DEFAULT 'arcade',
  entry_url TEXT NOT NULL,
  is_custom INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (telegram_id, game_id),
  FOREIGN KEY (telegram_id) REFERENCES users (telegram_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS catalog_games (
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
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS game_saves (
  telegram_id INTEGER NOT NULL,
  game_id TEXT NOT NULL,
  state_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (telegram_id, game_id),
  FOREIGN KEY (telegram_id) REFERENCES users (telegram_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS match_stakes (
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
  settled_at TEXT,
  FOREIGN KEY (telegram_id) REFERENCES users (telegram_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_users_xp ON users (xp DESC);
CREATE INDEX IF NOT EXISTS idx_users_best_neighbor ON users (best_neighbor DESC);
CREATE INDEX IF NOT EXISTS idx_users_best_g2048 ON users (best_g2048 DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions (telegram_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON game_sessions (telegram_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_catalog_games_created ON catalog_games (created_at ASC);
CREATE INDEX IF NOT EXISTS idx_match_stakes_user ON match_stakes (telegram_id, created_at DESC);
