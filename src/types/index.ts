export type TabId = 'games' | 'shop' | 'leaderboard' | 'profile';

export type GameGenre = 'all' | 'stealth' | 'puzzle' | 'arcade' | 'coming_soon';
export type GameStatus = 'active' | 'coming_soon';

export interface GameRecord {
  game_id: string;
  title: string;
  description: string;
  genre: Exclude<GameGenre, 'all' | 'coming_soon'>;
  genre_label: string;
  entry_url: string;
  version: string;
  is_featured: boolean;
  badge?: string;
  maintenance: boolean;
  max_score_per_sec: number;
  online_count: number;
  status: GameStatus;
  cover_image?: string;
  hero_image?: string;
  cover_variant?: 'orbit' | 'shadow';
  reward_per_100_score: number;
}

export interface TelegramUserInfo {
  id: number;
  first_name: string;
  username: string;
  photo_url?: string;
  is_telegram_env: boolean;
}

export interface UserStats {
  games_played: number;
  games_won: number;
  total_coins_earned: number;
  xp: number;
  streak_days: number;
  best_scores: Record<string, number>;
  referrals_count: number;
}

export interface UserSettings {
  sound_enabled: boolean;
  haptics_enabled: boolean;
}

export interface UserProfile {
  id: number;
  first_name: string;
  username: string;
  avatar_url: string;
  is_telegram_env: boolean;
  coins: number;
  stars: number;
  level: number;
  stats: UserStats;
  settings: UserSettings;
  referral_code: string;
  created_at: string;
}

export interface GameSession {
  session_token: string;
  game_id: string;
  user_id: number;
  started_at: number;
  last_heartbeat_at: number;
  heartbeat_count: number;
  finished_at?: number;
  used: boolean;
  score?: number;
  result?: 'win' | 'loss' | 'abort';
  duration_sec?: number;
  status: 'active' | 'completed' | 'rejected' | 'aborted';
  reject_reason?: string;
}

export interface SessionFinishPayload {
  sessionToken: string;
  score: number;
  result: 'win' | 'loss' | 'abort';
  durationSec: number;
  telemetry?: Record<string, unknown>;
}

export interface AntiCheatCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface SessionFinishResult {
  accepted: boolean;
  rejectReason?: string;
  checks: AntiCheatCheck[];
  gameId: string;
  score: number;
  result: 'win' | 'loss' | 'abort';
  durationSec: number;
  coinsAwarded: number;
  xpAwarded: number;
  isNewRecord: boolean;
  previousBest: number;
  multiplierApplied: number;
  user: UserProfile;
}

export type LeaderboardScope = 'global' | 'neighbor' | 'g2048';

export interface LeaderboardEntry {
  rank: number;
  user_id: number;
  name: string;
  username: string;
  avatar_url?: string;
  frame_class: string;
  score: number;
  is_current_user?: boolean;
}

export type ItemRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type ItemSlot = 'neighbor_skin' | 'hub_frame' | 'consumable' | 'stars_pack';
export type ShopCategory = 'skins' | 'frames' | 'consumables' | 'stars';

export interface ShopItem {
  item_id: string;
  title: string;
  description: string;
  category: ShopCategory;
  slot: ItemSlot;
  rarity: ItemRarity;
  compatible_games: string[];
  price_coins?: number;
  price_stars?: number;
  frame_class?: string;
  preview_gradient: string;
  preview_accent: string;
  icon_name: string;
  grant_coins?: number;
  grant_xp?: number;
  consumable_effect?: string;
  consumable?: boolean;
}

export interface InventoryItem {
  item_id: string;
  quantity: number;
  acquired_at: string;
}

export type EquippedMap = Partial<Record<'neighbor_skin' | 'hub_frame', string>>;

export type TransactionType =
  | 'game_reward'
  | 'daily_bonus'
  | 'shop_coins'
  | 'stars_purchase'
  | 'consumable_use'
  | 'anti_cheat_blocked'
  | 'stake_lock'
  | 'stake_payout'
  | 'stake_refund';

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  title: string;
  amount_coins?: number;
  amount_stars?: number;
  item_id?: string;
  game_id?: string;
  created_at: string;
}

export interface DailyBonusState {
  current_day: number;
  last_claim_date: string | null;
  available: boolean;
  rewards: { day: number; coins: number; xp: number }[];
}

export interface BridgeMessage<T extends object = Record<string, unknown>> {
  protocol: 'HUB_BRIDGE_V1';
  type: string;
  requestId: string;
  payload: T;
}

export interface BridgeEventLog {
  id: string;
  direction: 'HUB→GAME' | 'GAME→HUB' | 'SECURITY';
  type: string;
  message: BridgeMessage | Record<string, unknown>;
  timestamp: string;
  status: 'ok' | 'warn' | 'error';
}

export interface AchievementRecord {
  achievement_id: string;
  title: string;
  description: string;
  game_id: string; // 'hub' or specific game_id
  reward_coins: number;
  reward_xp: number;
  icon_name: string;
  rarity: ItemRarity;
}

export interface UnlockedAchievement {
  achievement_id: string;
  unlocked_at: string;
  source_game_id?: string;
}

export interface HubToast {
  id: string;
  title: string;
  subtitle?: string;
  kind: 'info' | 'success' | 'warning' | 'error';
}
