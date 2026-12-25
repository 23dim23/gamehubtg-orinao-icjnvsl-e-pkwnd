import {
  AchievementRecord,
  AntiCheatCheck,
  DailyBonusState,
  EquippedMap,
  GameGenre,
  GameRecord,
  GameSession,
  InventoryItem,
  LeaderboardEntry,
  LeaderboardScope,
  SessionFinishPayload,
  SessionFinishResult,
  ShopItem,
  TelegramUserInfo,
  TransactionRecord,
  UnlockedAchievement,
  UserProfile,
  UserSettings,
} from '../types';
import { GAMES_REGISTRY } from '../data/games';
import { ACHIEVEMENTS_REGISTRY } from '../data/achievements';
import { FRAME_CLASS_MAP, SHOP_ITEMS } from '../data/shop';
import { SEED_LEADERBOARD_PLAYERS } from '../data/leaderboards';
import { APP_ASSETS } from '../data/assets';
import { initTelegramWebApp, setHapticsEnabled } from './telegram';
import { setSoundEnabled } from './sound';
import {
  CloudHydrationSnapshot,
  deleteCloudGameLink,
  fetchCloudGameSave,
  patchCloudSettings,
  postCloudBuyCoins,
  postCloudBuyStars,
  postCloudDailyClaim,
  postCloudEquip,
  postCloudFinishSession,
  postCloudGameLink,
  postCloudHeartbeat,
  postCloudLeaveSession,
  postCloudLockStake,
  postCloudSettleMatch,
  postCloudStartSession,
  postCloudUnlockAchievement,
  putCloudGameSave,
} from './cloudSync';

const DB_STORAGE_KEY = 'nexus_play_db_v1';

interface MockDatabaseSchema {
  users: Record<string, UserProfile>;
  games: GameRecord[];
  game_url_overrides: Record<string, string>;
  custom_games: GameRecord[];
  game_sessions: Record<string, GameSession>;
  items: ShopItem[];
  user_inventory: Record<string, InventoryItem[]>;
  user_equipped: Record<string, EquippedMap>;
  user_achievements: Record<string, UnlockedAchievement[]>;
  transactions: Record<string, TransactionRecord[]>;
  daily_bonus: Record<string, { current_day: number; last_claim_date: string | null }>;
  game_saves?: Record<string, Record<string, Record<string, unknown>>>;
  active_user_id: number;
}

const DAILY_REWARDS = [
  { day: 1, coins: 80, xp: 40 },
  { day: 2, coins: 120, xp: 60 },
  { day: 3, coins: 180, xp: 90 },
  { day: 4, coins: 240, xp: 120 },
  { day: 5, coins: 320, xp: 160 },
  { day: 6, coins: 420, xp: 200 },
  { day: 7, coins: 650, xp: 350 },
];

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function createInitialUser(tgUser: TelegramUserInfo): UserProfile {
  return {
    id: tgUser.id,
    first_name: tgUser.first_name,
    username: tgUser.username,
    avatar_url: tgUser.photo_url || APP_ASSETS.avatarPlayer,
    is_telegram_env: tgUser.is_telegram_env,
    coins: 0,
    stars: 0,
    level: 1,
    stats: {
      games_played: 0,
      games_won: 0,
      total_coins_earned: 0,
      xp: 0,
      streak_days: 0,
      best_scores: {},
      referrals_count: 0,
    },
    settings: {
      sound_enabled: true,
      haptics_enabled: true,
    },
    referral_code: `ref_${tgUser.id}`,
    created_at: new Date().toISOString(),
  };
}

function createInitialDatabase(tgUser: TelegramUserInfo): MockDatabaseSchema {
  const uid = String(tgUser.id);
  const user = createInitialUser(tgUser);

  return {
    users: { [uid]: user },
    games: GAMES_REGISTRY.map((g) => ({ ...g })),
    game_url_overrides: {},
    custom_games: [],
    game_sessions: {},
    items: SHOP_ITEMS.map((i) => ({ ...i })),
    user_inventory: {
      [uid]: [
        { item_id: 'frame_graphite', quantity: 1, acquired_at: new Date().toISOString() },
      ],
    },
    user_equipped: {
      [uid]: {
        hub_frame: 'frame_graphite',
      },
    },
    user_achievements: {
      [uid]: [],
    },
    transactions: {
      [uid]: [],
    },
    daily_bonus: {
      [uid]: {
        current_day: 1,
        last_claim_date: null,
      },
    },
    active_user_id: tgUser.id,
  };
}

class HubApiService {
  private db: MockDatabaseSchema;
  private tgUser: TelegramUserInfo;
  private cloudActive = false;
  private onCloudSnapshot: ((snapshot: CloudHydrationSnapshot) => void) | null = null;
  private cloudSessionMap = new Map<string, string>();
  private cloudSessionPromises = new Map<string, Promise<string | null>>();

  constructor() {
    this.tgUser = initTelegramWebApp();
    this.db = this.loadDatabase();
    this.syncRuntimePreferences();
  }

  public setCloudActive(active: boolean): void {
    this.cloudActive = active;
  }

  public setCloudSnapshotListener(cb: ((snapshot: CloudHydrationSnapshot) => void) | null): void {
    this.onCloudSnapshot = cb;
  }

  private emitCloudSnapshot(snapshot: CloudHydrationSnapshot | null): void {
    if (!snapshot) return;
    this.applyCloudSnapshot(snapshot);
    this.onCloudSnapshot?.(snapshot);
  }

  public getDailyRaw(): { current_day: number; last_claim_date: string | null } {
    return this.db.daily_bonus[this.uid()] || { current_day: 1, last_claim_date: null };
  }

  public applyCloudSnapshot(snapshot: CloudHydrationSnapshot): void {
    const uid = this.uid();
    const current = this.db.users[uid];
    this.db.users[uid] = {
      ...current,
      ...snapshot.profilePatch,
      stats: {
        ...current.stats,
        ...(snapshot.profilePatch.stats || {}),
        best_scores: {
          ...current.stats.best_scores,
          ...(snapshot.profilePatch.stats?.best_scores || {}),
        },
      },
      settings: {
        ...current.settings,
        ...(snapshot.profilePatch.settings || {}),
      },
    };
    this.db.user_equipped[uid] = { ...snapshot.equipped };
    this.db.daily_bonus[uid] = { ...snapshot.daily };
    this.db.user_inventory[uid] = snapshot.inventory;
    this.db.user_achievements[uid] = snapshot.achievements;
    this.db.transactions[uid] = snapshot.transactions;
    this.db.game_url_overrides = { ...snapshot.urlOverrides };
    this.db.custom_games = snapshot.customGames;
    this.saveDatabase();
    this.syncRuntimePreferences();
  }

  public applyCloudCatalog(customGames: GameRecord[], urlOverrides: Record<string, string>): void {
    this.db.custom_games = customGames.map((g) => ({ ...g }));
    this.db.game_url_overrides = { ...urlOverrides };
    this.saveDatabase();
  }

  private loadDatabase(): MockDatabaseSchema {
    try {
      const raw = localStorage.getItem(DB_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MockDatabaseSchema;
        if (parsed && parsed.users && parsed.games && parsed.items) {
          // Ensure static catalog definitions stay fresh while preserving player data
          parsed.games = GAMES_REGISTRY.map((g) => ({ ...g }));
          parsed.items = SHOP_ITEMS.map((i) => ({ ...i }));
          parsed.game_url_overrides = parsed.game_url_overrides || {};
          parsed.custom_games = parsed.custom_games || [];
          parsed.user_achievements = parsed.user_achievements || {};
          const uid = String(this.tgUser.id);
          if (!parsed.users[uid]) {
            const fresh = createInitialDatabase(this.tgUser);
            parsed.users[uid] = fresh.users[uid];
            parsed.user_inventory[uid] = fresh.user_inventory[uid];
            parsed.user_equipped[uid] = fresh.user_equipped[uid];
            parsed.user_achievements[uid] = [];
            parsed.transactions[uid] = fresh.transactions[uid];
            parsed.daily_bonus[uid] = fresh.daily_bonus[uid];
          } else {
            parsed.user_achievements[uid] = parsed.user_achievements[uid] || [];
            // Keep Telegram identity fresh when running inside Telegram
            if (this.tgUser.is_telegram_env) {
              parsed.users[uid].first_name = this.tgUser.first_name;
              parsed.users[uid].username = this.tgUser.username;
              if (this.tgUser.photo_url) {
                parsed.users[uid].avatar_url = this.tgUser.photo_url;
              }
              parsed.users[uid].is_telegram_env = true;
            }
          }
          parsed.active_user_id = this.tgUser.id;
          return parsed;
        }
      }
    } catch {
      // Corrupt storage fallback
    }
    const fresh = createInitialDatabase(this.tgUser);
    this.saveDatabase(fresh);
    return fresh;
  }

  private saveDatabase(target: MockDatabaseSchema = this.db): void {
    try {
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(target));
    } catch {
      // Quota exceeded or private mode
    }
  }

  private uid(): string {
    return String(this.db.active_user_id);
  }

  private syncRuntimePreferences(): void {
    const profile = this.getProfile();
    setSoundEnabled(profile.settings.sound_enabled);
    setHapticsEnabled(profile.settings.haptics_enabled);
  }

  private addTransaction(tx: Omit<TransactionRecord, 'id' | 'created_at'>): void {
    const uid = this.uid();
    const list = this.db.transactions[uid] || [];
    const entry: TransactionRecord = {
      ...tx,
      id: generateId('tx'),
      created_at: new Date().toISOString(),
    };
    this.db.transactions[uid] = [entry, ...list].slice(0, 35);
  }

  private recalculateLevel(xp: number): number {
    return Math.max(1, Math.floor(xp / 600) + 1);
  }

  public getProfile(): UserProfile {
    const user = this.db.users[this.uid()];
    return {
      ...user,
      stats: { ...user.stats, best_scores: { ...user.stats.best_scores } },
      settings: { ...user.settings },
    };
  }

  public getGames(): GameRecord[] {
    const overrides = this.db.game_url_overrides || {};
    const baseGames = this.db.games.map((g) => {
      const overrideUrl = overrides[g.game_id];
      if (overrideUrl !== undefined) {
        return {
          ...g,
          entry_url: overrideUrl,
          status: overrideUrl.trim() ? ('active' as const) : g.status,
        };
      }
      return { ...g };
    });
    const custom = (this.db.custom_games || []).map((g) => ({ ...g }));
    return [...baseGames, ...custom];
  }

  public getGameById(gameId: string): GameRecord | undefined {
    return this.getGames().find((g) => g.game_id === gameId);
  }

  public validateGameUrl(rawUrl: string): { ok: boolean; normalized: string; error?: string } {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return { ok: true, normalized: '' };
    }
    try {
      const parsed = new URL(trimmed);
      const isHttps = parsed.protocol === 'https:';
      const isLocalHttp =
        parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
      if (!isHttps && !isLocalHttp) {
        return { ok: false, normalized: '', error: 'Нужна ссылка https:// (или http://localhost)' };
      }
      return { ok: true, normalized: parsed.toString() };
    } catch {
      return { ok: false, normalized: '', error: 'Некорректный формат ссылки URL' };
    }
  }

  public validateCoverUrl(rawUrl: string): { ok: boolean; normalized: string; error?: string } {
    const trimmed = rawUrl.trim();
    if (!trimmed) return { ok: true, normalized: '' };
    if (trimmed.startsWith('/assets/') && !trimmed.includes('..')) {
      return { ok: true, normalized: trimmed };
    }
    return this.validateGameUrl(trimmed);
  }

  public updateGameEntryUrl(
    gameId: string,
    rawUrl: string,
    onCloudResult?: (res: { ok: boolean; error?: string; games: GameRecord[] }) => void,
    rawCoverUrl?: string,
  ): { ok: boolean; error?: string; games: GameRecord[] } {
    const check = this.validateGameUrl(rawUrl);
    if (!check.ok) {
      return { ok: false, error: check.error, games: this.getGames() };
    }
    let coverNormalized: string | undefined;
    if (rawCoverUrl !== undefined) {
      const coverCheck = this.validateCoverUrl(rawCoverUrl);
      if (!coverCheck.ok) {
        return { ok: false, error: coverCheck.error || 'Некорректная ссылка на обложку', games: this.getGames() };
      }
      coverNormalized = coverCheck.normalized;
    }
    const customIdx = (this.db.custom_games || []).findIndex((g) => g.game_id === gameId);
    if (customIdx >= 0) {
      this.db.custom_games[customIdx].entry_url = check.normalized;
      this.db.custom_games[customIdx].status = 'active';
      if (coverNormalized !== undefined) {
        this.db.custom_games[customIdx].cover_image = coverNormalized || undefined;
        this.db.custom_games[customIdx].hero_image = coverNormalized || undefined;
      }
    } else {
      this.db.game_url_overrides = this.db.game_url_overrides || {};
      if (check.normalized) {
        this.db.game_url_overrides[gameId] = check.normalized;
      } else {
        delete this.db.game_url_overrides[gameId];
      }
    }
    this.saveDatabase();
    if (this.cloudActive) {
      const target = this.getGameById(gameId);
      if (target) {
        postCloudGameLink(target, target.game_id.startsWith('ext_'))
          .then((res) => {
            if (res.ok && res.catalog) {
              this.applyCloudCatalog(res.catalog.customGames, res.catalog.urlOverrides);
            }
            onCloudResult?.({ ok: res.ok, error: res.error, games: this.getGames() });
          })
          .catch(() => {
            onCloudResult?.({ ok: false, error: 'network_error', games: this.getGames() });
          });
      }
    }
    return { ok: true, games: this.getGames() };
  }

  public addCustomGame(
    input: {
      title: string;
      description: string;
      genre: Exclude<GameGenre, 'all' | 'coming_soon'>;
      entryUrl: string;
      coverUrl?: string;
    },
    onCloudResult?: (res: { ok: boolean; error?: string; games: GameRecord[] }) => void,
  ): { ok: boolean; error?: string; game?: GameRecord; games: GameRecord[] } {
    const title = input.title.trim();
    if (!title) {
      return { ok: false, error: 'Введите название игры', games: this.getGames() };
    }
    const urlCheck = this.validateGameUrl(input.entryUrl);
    if (!urlCheck.ok || !urlCheck.normalized) {
      return { ok: false, error: urlCheck.error || 'Укажите ссылку https:// на игру', games: this.getGames() };
    }
    const coverCheck = this.validateCoverUrl(input.coverUrl || '');
    if (!coverCheck.ok) {
      return { ok: false, error: coverCheck.error || 'Некорректная ссылка на обложку', games: this.getGames() };
    }
    const genreLabels: Record<Exclude<GameGenre, 'all' | 'coming_soon'>, string> = {
      stealth: 'Стелс',
      puzzle: 'Головоломки',
      arcade: 'Аркады',
    };
    const newGame: GameRecord = {
      game_id: generateId('ext'),
      title,
      description: input.description.trim() || 'Внешняя игра, подключенная по прямой ссылке.',
      genre: input.genre,
      genre_label: genreLabels[input.genre],
      entry_url: urlCheck.normalized,
      cover_image: coverCheck.normalized || undefined,
      hero_image: coverCheck.normalized || undefined,
      version: '1.0.0',
      is_featured: false,
      maintenance: false,
      max_score_per_sec: 150,
      online_count: 0,
      status: 'active',
      cover_variant: input.genre === 'puzzle' ? 'orbit' : 'shadow',
      reward_per_100_score: 12,
    };
    this.db.custom_games = [...(this.db.custom_games || []), newGame];
    this.saveDatabase();
    if (this.cloudActive) {
      postCloudGameLink(newGame, true)
        .then((res) => {
          if (res.ok && res.catalog) {
            this.applyCloudCatalog(res.catalog.customGames, res.catalog.urlOverrides);
          }
          onCloudResult?.({ ok: res.ok, error: res.error, games: this.getGames() });
        })
        .catch(() => {
          onCloudResult?.({ ok: false, error: 'network_error', games: this.getGames() });
        });
    }
    return { ok: true, game: newGame, games: this.getGames() };
  }

  public removeCustomGame(
    gameId: string,
    onCloudResult?: (res: { ok: boolean; error?: string; games: GameRecord[] }) => void,
  ): GameRecord[] {
    this.db.custom_games = (this.db.custom_games || []).filter((g) => g.game_id !== gameId);
    this.saveDatabase();
    if (this.cloudActive) {
      deleteCloudGameLink(gameId)
        .then((res) => {
          if (res.ok && res.catalog) {
            this.applyCloudCatalog(res.catalog.customGames, res.catalog.urlOverrides);
          }
          onCloudResult?.({ ok: res.ok, error: res.error, games: this.getGames() });
        })
        .catch(() => {
          onCloudResult?.({ ok: false, error: 'network_error', games: this.getGames() });
        });
    }
    return this.getGames();
  }

  public getAchievements(): AchievementRecord[] {
    return ACHIEVEMENTS_REGISTRY.map((a) => ({ ...a }));
  }

  public getUnlockedAchievements(): UnlockedAchievement[] {
    return (this.db.user_achievements[this.uid()] || []).map((a) => ({ ...a }));
  }

  public unlockAchievement(
    achievementId: string,
    sourceGameId?: string,
  ): { unlocked: boolean; achievement?: AchievementRecord; alreadyUnlocked?: boolean; error?: string; user: UserProfile } {
    const def = ACHIEVEMENTS_REGISTRY.find((a) => a.achievement_id === achievementId);
    if (!def) {
      return { unlocked: false, error: `Достижение "${achievementId}" не найдено`, user: this.getProfile() };
    }
    const uid = this.uid();
    const list = this.db.user_achievements[uid] || [];
    if (list.some((item) => item.achievement_id === achievementId)) {
      return { unlocked: false, alreadyUnlocked: true, achievement: { ...def }, user: this.getProfile() };
    }

    list.push({
      achievement_id: def.achievement_id,
      unlocked_at: new Date().toISOString(),
      source_game_id: sourceGameId,
    });
    this.db.user_achievements[uid] = list;

    const user = this.db.users[uid];
    user.coins += def.reward_coins;
    user.stats.total_coins_earned += def.reward_coins;
    user.stats.xp += def.reward_xp;
    user.level = this.recalculateLevel(user.stats.xp);

    this.addTransaction({
      type: 'daily_bonus',
      title: `Достижение: ${def.title}`,
      amount_coins: def.reward_coins,
      game_id: sourceGameId || def.game_id,
    });

    this.saveDatabase();
    if (this.cloudActive) {
      postCloudUnlockAchievement(def.achievement_id, sourceGameId || def.game_id)
        .then((snap) => this.emitCloudSnapshot(snap))
        .catch(() => {});
    }
    return { unlocked: true, achievement: { ...def }, user: this.getProfile() };
  }

  public getItems(): ShopItem[] {
    return this.db.items.map((i) => ({ ...i }));
  }

  public getItemById(itemId: string): ShopItem | undefined {
    const item = this.db.items.find((i) => i.item_id === itemId);
    return item ? { ...item } : undefined;
  }

  public getInventory(): InventoryItem[] {
    return (this.db.user_inventory[this.uid()] || []).map((i) => ({ ...i }));
  }

  public getEquipped(): EquippedMap {
    return { ...(this.db.user_equipped[this.uid()] || {}) };
  }

  public getEquippedSkinsList(): string[] {
    const eq = this.getEquipped();
    return Object.values(eq).filter((v): v is string => Boolean(v));
  }

  public getTransactions(): TransactionRecord[] {
    return (this.db.transactions[this.uid()] || []).map((t) => ({ ...t }));
  }

  public getSettings(): UserSettings {
    return { ...this.db.users[this.uid()].settings };
  }

  public updateSettings(patch: Partial<UserSettings>): UserSettings {
    const user = this.db.users[this.uid()];
    user.settings = { ...user.settings, ...patch };
    this.saveDatabase();
    this.syncRuntimePreferences();
    if (this.cloudActive) {
      patchCloudSettings(patch).catch(() => {});
    }
    return { ...user.settings };
  }

  public getDailyBonusState(): DailyBonusState {
    const state = this.db.daily_bonus[this.uid()] || { current_day: 1, last_claim_date: null };
    const available = state.last_claim_date !== todayKey();
    return {
      current_day: state.current_day,
      last_claim_date: state.last_claim_date,
      available,
      rewards: DAILY_REWARDS,
    };
  }

  public claimDailyBonus(): { ok: boolean; error?: string; coins?: number; xp?: number; day?: number; user: UserProfile } {
    const uid = this.uid();
    const state = this.db.daily_bonus[uid] || { current_day: 1, last_claim_date: null };
    const today = todayKey();
    if (state.last_claim_date === today) {
      return { ok: false, error: 'Бонус за сегодня уже получен', user: this.getProfile() };
    }

    const reward = DAILY_REWARDS[(state.current_day - 1) % DAILY_REWARDS.length];
    const user = this.db.users[uid];
    user.coins += reward.coins;
    user.stats.total_coins_earned += reward.coins;
    user.stats.xp += reward.xp;
    user.stats.streak_days = Math.max(user.stats.streak_days + 1, state.current_day);
    user.level = this.recalculateLevel(user.stats.xp);

    state.last_claim_date = today;
    state.current_day = (state.current_day % DAILY_REWARDS.length) + 1;
    this.db.daily_bonus[uid] = state;

    this.addTransaction({
      type: 'daily_bonus',
      title: `Ежедневный бонус · День ${reward.day}`,
      amount_coins: reward.coins,
    });

    this.saveDatabase();
    if (this.cloudActive) {
      postCloudDailyClaim()
        .then((snap) => this.emitCloudSnapshot(snap))
        .catch(() => {});
    } else {
      this.unlockAchievement('hub_daily_fan', 'hub');
    }
    return {
      ok: true,
      coins: reward.coins,
      xp: reward.xp,
      day: reward.day,
      user: this.getProfile(),
    };
  }

  public startSession(gameId: string): GameSession {
    const game = this.getGameById(gameId);
    if (!game) {
      throw new Error(`Игра "${gameId}" не найдена`);
    }
    const token = generateId(`sess_${gameId}`);
    const now = Date.now();
    const session: GameSession = {
      session_token: token,
      game_id: gameId,
      user_id: this.db.active_user_id,
      started_at: now,
      last_heartbeat_at: now,
      heartbeat_count: 0,
      used: false,
      status: 'active',
    };
    this.db.game_sessions[token] = session;
    this.saveDatabase();
    if (this.cloudActive) {
      const p = postCloudStartSession(gameId)
        .then((serverToken) => {
          if (serverToken) {
            this.cloudSessionMap.set(token, serverToken);
          }
          return serverToken;
        })
        .catch(() => null);
      this.cloudSessionPromises.set(token, p);
    }
    return { ...session };
  }

  public sendHeartbeat(sessionToken: string): { ok: boolean; heartbeatCount: number; lastHeartbeatAt: number } {
    const session = this.db.game_sessions[sessionToken];
    if (!session || session.used || session.status !== 'active') {
      return { ok: false, heartbeatCount: 0, lastHeartbeatAt: 0 };
    }
    session.last_heartbeat_at = Date.now();
    session.heartbeat_count += 1;
    this.saveDatabase();
    if (this.cloudActive) {
      const serverToken = this.cloudSessionMap.get(sessionToken);
      if (serverToken) {
        postCloudHeartbeat(serverToken).catch(() => {});
      }
    }
    return {
      ok: true,
      heartbeatCount: session.heartbeat_count,
      lastHeartbeatAt: session.last_heartbeat_at,
    };
  }

  public leaveSession(sessionToken: string): void {
    const session = this.db.game_sessions[sessionToken];
    if (session && !session.used && session.status === 'active') {
      session.used = true;
      session.status = 'aborted';
      this.saveDatabase();
    }
    if (this.cloudActive) {
      const serverToken = this.cloudSessionMap.get(sessionToken);
      if (serverToken) {
        postCloudLeaveSession(serverToken).catch(() => {});
        this.cloudSessionMap.delete(sessionToken);
        this.cloudSessionPromises.delete(sessionToken);
        return;
      }
      const pending = this.cloudSessionPromises.get(sessionToken);
      if (pending) {
        pending
          .then((tok) => {
            if (tok) postCloudLeaveSession(tok).catch(() => {});
          })
          .catch(() => {})
          .finally(() => {
            this.cloudSessionMap.delete(sessionToken);
            this.cloudSessionPromises.delete(sessionToken);
          });
      }
    }
  }

  public finishSession(sessionToken: string, payload: SessionFinishPayload): SessionFinishResult {
    const uid = this.uid();
    const user = this.db.users[uid];
    const session = this.db.game_sessions[sessionToken];
    const checks: AntiCheatCheck[] = [];

    if (!session) {
      checks.push({ name: 'Токен сессии', passed: false, detail: 'Сессия не найдена в реестре' });
      return {
        accepted: false,
        rejectReason: 'Недействительный токен сессии',
        checks,
        gameId: 'unknown',
        score: payload.score,
        result: payload.result,
        durationSec: payload.durationSec,
        coinsAwarded: 0,
        xpAwarded: 0,
        isNewRecord: false,
        previousBest: 0,
        multiplierApplied: 1,
        user: this.getProfile(),
      };
    }

    const game = this.getGameById(session.game_id);
    const previousBest = user.stats.best_scores[session.game_id] || 0;

    // Check 1: One-time token replay check
    const tokenUnused = !session.used && session.status === 'active';
    checks.push({
      name: 'Одноразовый токен',
      passed: tokenUnused,
      detail: tokenUnused ? 'Токен активен и ранее не использовался' : 'Обнаружен повторный запрос с тем же токеном',
    });

    // Check 2: Duration sanity check
    const realElapsedSec = Math.max(1, (Date.now() - session.started_at) / 1000);
    const reportedDuration = Math.max(1, Number(payload.durationSec) || 1);
    const effectiveDuration = Math.max(reportedDuration, realElapsedSec);
    const durationValid = reportedDuration >= 1 && reportedDuration <= realElapsedSec + 180;
    checks.push({
      name: 'Контроль длительности',
      passed: durationValid,
      detail: `Отчет: ${Math.round(reportedDuration)}с · Сервер: ${Math.round(realElapsedSec)}с`,
    });

    // Check 3: Score rate (max_score_per_sec)
    const cleanScore = Math.max(0, Math.round(Number(payload.score) || 0));
    const maxRate = game?.max_score_per_sec ?? 100;
    const scorePerSec = cleanScore / effectiveDuration;
    const rateValid = scorePerSec <= maxRate;
    checks.push({
      name: 'Лимит очков/сек',
      passed: rateValid,
      detail: `${scorePerSec.toFixed(1)} очк/с (лимит ${maxRate} очк/с)`,
    });

    // Check 4: Telemetry integrity
    const telemetryTampered = Boolean(payload.telemetry && payload.telemetry.cheatFlag === true);
    checks.push({
      name: 'Целостность телеметрии',
      passed: !telemetryTampered,
      detail: telemetryTampered ? 'Обнаружена аномалия контрольной суммы' : 'Пакет телеметрии корректен',
    });

    const allPassed = checks.every((c) => c.passed);

    session.used = true;
    session.finished_at = Date.now();
    session.score = cleanScore;
    session.result = payload.result;
    session.duration_sec = Math.round(reportedDuration);

    if (!allPassed) {
      const firstFail = checks.find((c) => !c.passed);
      session.status = 'rejected';
      session.reject_reason = firstFail?.detail || 'Нарушение правил античита';
      this.addTransaction({
        type: 'anti_cheat_blocked',
        title: `${game?.title || session.game_id} · Отклонено античитом`,
        amount_coins: 0,
        game_id: session.game_id,
      });
      this.saveDatabase();
      if (this.cloudActive) {
        this.forwardFinishToCloud(sessionToken, cleanScore, payload.result, Math.round(reportedDuration), payload.telemetry);
      } else {
        this.unlockAchievement('hub_anticheat_guard', session.game_id);
      }
      return {
        accepted: false,
        rejectReason: `${firstFail?.name}: ${firstFail?.detail}`,
        checks,
        gameId: session.game_id,
        score: cleanScore,
        result: payload.result,
        durationSec: Math.round(reportedDuration),
        coinsAwarded: 0,
        xpAwarded: 0,
        isNewRecord: false,
        previousBest,
        multiplierApplied: 1,
        user: this.getProfile(),
      };
    }

    session.status = payload.result === 'abort' ? 'aborted' : 'completed';

    // Consumable multipliers
    const inv = this.db.user_inventory[uid] || [];
    let coinMult = 1;
    let xpMult = 1;

    if (payload.result !== 'abort') {
      const x2Idx = inv.findIndex((item) => item.item_id === 'cons_coin_x2' && item.quantity > 0);
      if (x2Idx >= 0) {
        coinMult = 2;
        inv[x2Idx].quantity -= 1;
        if (inv[x2Idx].quantity <= 0) inv.splice(x2Idx, 1);
      }

      const xpIdx = inv.findIndex((item) => item.item_id === 'cons_xp_boost' && item.quantity > 0);
      if (xpIdx >= 0) {
        xpMult = 1.5;
        inv[xpIdx].quantity -= 1;
        if (inv[xpIdx].quantity <= 0) inv.splice(xpIdx, 1);
      }
      this.db.user_inventory[uid] = inv;
    }

    const baseRate = game?.reward_per_100_score ?? 10;
    const baseCoins = payload.result === 'win'
      ? Math.max(25, Math.round((cleanScore / 100) * baseRate))
      : payload.result === 'loss'
        ? Math.max(10, Math.round((cleanScore / 100) * (baseRate * 0.45)))
        : 0;

    const coinsAwarded = Math.round(baseCoins * coinMult);
    const baseXp = payload.result === 'win'
      ? Math.max(30, Math.round(cleanScore / 18) + 25)
      : payload.result === 'loss'
        ? Math.max(12, Math.round(cleanScore / 35) + 10)
        : 0;
    const xpAwarded = Math.round(baseXp * xpMult);

    user.coins += coinsAwarded;
    user.stats.games_played += 1;
    if (payload.result === 'win') {
      user.stats.games_won += 1;
    }
    user.stats.total_coins_earned += coinsAwarded;
    user.stats.xp += xpAwarded;
    user.level = this.recalculateLevel(user.stats.xp);

    const isNewRecord = cleanScore > previousBest;
    if (isNewRecord) {
      user.stats.best_scores[session.game_id] = cleanScore;
    }

    if (coinsAwarded > 0) {
      const outcomeLabel = payload.result === 'win' ? 'Победа' : 'Партия';
      const bonusSuffix = coinMult > 1 ? ' (×2)' : '';
      this.addTransaction({
        type: 'game_reward',
        title: `${game?.title || session.game_id} · ${outcomeLabel}${bonusSuffix}`,
        amount_coins: coinsAwarded,
        game_id: session.game_id,
      });
    }

    this.saveDatabase();
    if (this.cloudActive) {
      this.forwardFinishToCloud(sessionToken, cleanScore, payload.result, Math.round(reportedDuration), payload.telemetry);
    } else {
      if (payload.result === 'win') {
        this.unlockAchievement('hub_first_win', session.game_id);
      }
      if (session.game_id === 'g2048' && cleanScore >= 1024) {
        this.unlockAchievement('g2048_gold_tile', 'g2048');
      }
    }

    return {
      accepted: true,
      checks,
      gameId: session.game_id,
      score: cleanScore,
      result: payload.result,
      durationSec: Math.round(reportedDuration),
      coinsAwarded,
      xpAwarded,
      isNewRecord,
      previousBest,
      multiplierApplied: coinMult,
      user: this.getProfile(),
    };
  }

  public getLeaderboard(scope: LeaderboardScope): {
    entries: LeaderboardEntry[];
    currentUser: LeaderboardEntry;
  } {
    const profile = this.getProfile();
    const equipped = this.getEquipped();
    const userFrameClass = FRAME_CLASS_MAP[equipped.hub_frame || 'frame_graphite'] || 'hub-frame-default';
    const userScore =
      scope === 'global'
        ? profile.stats.xp
        : profile.stats.best_scores[scope] || 0;

    const combined: LeaderboardEntry[] = SEED_LEADERBOARD_PLAYERS.map((p) => ({
      rank: 0,
      user_id: p.user_id,
      name: p.name,
      username: p.username,
      frame_class: p.frame_class,
      score: p.scores[scope],
      is_current_user: false,
    }));

    combined.push({
      rank: 0,
      user_id: profile.id,
      name: profile.first_name,
      username: profile.username,
      avatar_url: profile.avatar_url,
      frame_class: userFrameClass,
      score: userScore,
      is_current_user: true,
    });

    combined.sort((a, b) => b.score - a.score);
    combined.forEach((entry, idx) => {
      entry.rank = idx + 1;
    });

    const currentUser = combined.find((e) => e.is_current_user)!;
    return { entries: combined, currentUser };
  }

  public buyItemWithCoins(itemId: string): { ok: boolean; error?: string; item?: ShopItem; user: UserProfile } {
    const uid = this.uid();
    const user = this.db.users[uid];
    const item = this.db.items.find((i) => i.item_id === itemId);
    if (!item) {
      return { ok: false, error: 'Товар не найден', user: this.getProfile() };
    }
    if (item.price_coins === undefined) {
      return { ok: false, error: 'Товар доступен только за Telegram Stars', user: this.getProfile() };
    }

    const inv = this.db.user_inventory[uid] || [];
    const existing = inv.find((entry) => entry.item_id === item.item_id);
    if (existing && !item.consumable) {
      return { ok: false, error: 'Этот предмет уже в коллекции', user: this.getProfile() };
    }

    if (user.coins < item.price_coins) {
      return { ok: false, error: 'Недостаточно монет', user: this.getProfile() };
    }

    user.coins -= item.price_coins;
    if (existing) {
      existing.quantity += 1;
    } else {
      inv.push({ item_id: item.item_id, quantity: 1, acquired_at: new Date().toISOString() });
    }
    this.db.user_inventory[uid] = inv;

    this.addTransaction({
      type: 'shop_coins',
      title: `Покупка: ${item.title}`,
      amount_coins: -item.price_coins,
      item_id: item.item_id,
    });

    this.saveDatabase();
    if (this.cloudActive) {
      postCloudBuyCoins(item.item_id)
        .then((snap) => this.emitCloudSnapshot(snap))
        .catch(() => {});
    }
    return { ok: true, item: { ...item }, user: this.getProfile() };
  }

  public createStarsInvoice(itemId: string): {
    ok: boolean;
    invoiceId?: string;
    error?: string;
    item?: ShopItem;
    user: UserProfile;
  } {
    const uid = this.uid();
    const user = this.db.users[uid];
    const item = this.db.items.find((i) => i.item_id === itemId);
    if (!item) {
      return { ok: false, error: 'Товар не найден', user: this.getProfile() };
    }
    if (!item.price_stars) {
      return { ok: false, error: 'Цена в Telegram Stars не задана', user: this.getProfile() };
    }

    const inv = this.db.user_inventory[uid] || [];
    const existing = inv.find((entry) => entry.item_id === item.item_id);
    if (existing && !item.consumable && item.slot !== 'stars_pack') {
      return { ok: false, error: 'Этот предмет уже куплен', user: this.getProfile() };
    }

    if (user.stars < item.price_stars) {
      return { ok: false, error: 'Недостаточно Stars на тестовом балансе', user: this.getProfile() };
    }

    const invoiceId = generateId('tg_star_inv');
    user.stars -= item.price_stars;

    if (item.slot === 'stars_pack') {
      if (item.grant_coins) {
        user.coins += item.grant_coins;
        user.stats.total_coins_earned += item.grant_coins;
      }
      if (item.grant_xp) {
        user.stats.xp += item.grant_xp;
        user.level = this.recalculateLevel(user.stats.xp);
      }
    } else if (existing) {
      existing.quantity += 1;
    } else {
      inv.push({ item_id: item.item_id, quantity: 1, acquired_at: new Date().toISOString() });
    }

    this.db.user_inventory[uid] = inv;
    this.addTransaction({
      type: 'stars_purchase',
      title: `Telegram Stars: ${item.title}`,
      amount_stars: -item.price_stars,
      amount_coins: item.grant_coins || undefined,
      item_id: item.item_id,
    });

    this.saveDatabase();
    if (this.cloudActive) {
      postCloudBuyStars(item.item_id)
        .then((snap) => this.emitCloudSnapshot(snap))
        .catch(() => {});
    }
    return {
      ok: true,
      invoiceId,
      item: { ...item },
      user: this.getProfile(),
    };
  }

  public equipItem(
    slot: 'neighbor_skin' | 'hub_frame',
    itemId: string | null,
  ): { ok: boolean; error?: string; equipped: EquippedMap } {
    const uid = this.uid();
    const equipped = this.db.user_equipped[uid] || {};

    if (itemId === null) {
      if (slot === 'hub_frame') {
        equipped.hub_frame = 'frame_graphite';
      } else {
        equipped.neighbor_skin = 'skin_classic_sneak';
      }
      this.db.user_equipped[uid] = equipped;
      this.saveDatabase();
      return { ok: true, equipped: { ...equipped } };
    }

    const inv = this.db.user_inventory[uid] || [];
    const owned = inv.some((i) => i.item_id === itemId && i.quantity > 0);
    if (!owned) {
      return { ok: false, error: 'Сначала приобретите этот предмет', equipped: { ...equipped } };
    }

    equipped[slot] = itemId;
    this.db.user_equipped[uid] = equipped;
    this.saveDatabase();
    if (this.cloudActive) {
      postCloudEquip(slot, itemId)
        .then((snap) => this.emitCloudSnapshot(snap))
        .catch(() => {});
    } else if (itemId !== 'frame_graphite' && itemId !== 'skin_classic_sneak') {
      this.unlockAchievement('hub_style_icon', 'hub');
    }
    return { ok: true, equipped: { ...equipped } };
  }

  private forwardFinishToCloud(
    localToken: string,
    score: number,
    result: 'win' | 'loss' | 'abort',
    durationSec: number,
    telemetry?: Record<string, unknown>,
  ): void {
    const resolveToken = async (): Promise<string | null> => {
      const immediate = this.cloudSessionMap.get(localToken);
      if (immediate) return immediate;
      const pending = this.cloudSessionPromises.get(localToken);
      return pending ? await pending : null;
    };

    resolveToken()
      .then((serverToken) => {
        if (!serverToken) return null;
        return postCloudFinishSession({
          sessionToken: serverToken,
          score,
          result,
          durationSec,
          telemetry,
        });
      })
      .then((snap) => this.emitCloudSnapshot(snap))
      .catch(() => {})
      .finally(() => {
        this.cloudSessionMap.delete(localToken);
        this.cloudSessionPromises.delete(localToken);
      });
  }

  public getGameSave(gameId: string): Record<string, unknown> | null {
    const uid = this.uid();
    const userSaves = this.db.game_saves?.[uid];
    const saved = userSaves?.[gameId];
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
  }

  public async fetchGameSaveForInit(gameId: string): Promise<Record<string, unknown> | null> {
    const local = this.getGameSave(gameId);
    if (!this.cloudActive) {
      return local;
    }
    try {
      const res = await fetchCloudGameSave(gameId);
      if (res.ok) {
        if (res.state) {
          this.setLocalGameSave(gameId, res.state);
          return res.state;
        }
        return null;
      }
    } catch {
      // Fallback to local cache on network failure
    }
    return local;
  }

  private setLocalGameSave(gameId: string, state: Record<string, unknown>): void {
    const uid = this.uid();
    if (!this.db.game_saves) this.db.game_saves = {};
    if (!this.db.game_saves[uid]) this.db.game_saves[uid] = {};
    this.db.game_saves[uid][gameId] = state;
    this.saveDatabase();
  }

  public async saveGameState(
    gameId: string,
    state: Record<string, unknown>,
  ): Promise<{ ok: boolean; synced: boolean; updatedAt: string; error?: string }> {
    const nowIso = new Date().toISOString();
    this.setLocalGameSave(gameId, state);
    if (!this.cloudActive) {
      return { ok: true, synced: false, updatedAt: nowIso };
    }
    const res = await putCloudGameSave(gameId, state);
    if (res.ok) {
      return { ok: true, synced: true, updatedAt: res.updatedAt || nowIso };
    }
    return { ok: false, synced: false, updatedAt: nowIso, error: res.error || 'cloud_save_failed' };
  }

  public async lockMatchStake(payload: {
    gameId: string;
    stakeCoins: number;
    mode: 'bot' | 'pvp';
    roomCode?: string;
  }): Promise<{
    ok: boolean;
    matchId?: string;
    stakeCoins?: number;
    potCoins?: number;
    newBalance?: number;
    error?: string;
  }> {
    const stake = Math.round(Number(payload.stakeCoins) || 0);
    if (!Number.isSafeInteger(stake) || stake < 0 || stake > 1000) {
      return { ok: false, error: 'Ставка должна быть от 0 до 1000 монет' };
    }

    if (this.cloudActive) {
      const res = await postCloudLockStake({
        gameId: payload.gameId,
        stakeCoins: stake,
        mode: payload.mode,
        roomCode: payload.roomCode,
      });
      if (res.ok && res.matchId) {
        if (res.snapshot) {
          this.emitCloudSnapshot(res.snapshot);
        }
        return {
          ok: true,
          matchId: res.matchId,
          stakeCoins: res.stakeCoins ?? stake,
          potCoins: res.potCoins ?? stake * 2,
          newBalance: res.newBalance ?? this.getProfile().coins,
        };
      }
      return { ok: false, error: res.error || 'Недостаточно монет для ставки' };
    }

    // Local fallback (outside Telegram)
    const uid = this.uid();
    const user = this.db.users[uid];
    if (stake > 0) {
      if (user.coins < stake) {
        return { ok: false, error: 'Недостаточно монет для ставки' };
      }
      user.coins -= stake;
      this.addTransaction({
        type: 'stake_lock',
        title: `Ставка (${payload.gameId})`,
        amount_coins: -stake,
        game_id: payload.gameId,
      });
      this.saveDatabase();
    }
    return {
      ok: true,
      matchId: generateId('match'),
      stakeCoins: stake,
      potCoins: stake * 2,
      newBalance: user.coins,
    };
  }

  public async settleMatchStake(payload: {
    matchId: string;
    gameId: string;
    stakeCoins: number;
    outcome: 'win' | 'loss' | 'draw';
  }): Promise<{
    ok: boolean;
    matchId: string;
    outcome: 'win' | 'loss' | 'draw';
    payoutCoins: number;
    newBalance: number;
    error?: string;
  }> {
    if (this.cloudActive) {
      const res = await postCloudSettleMatch({
        matchId: payload.matchId,
        outcome: payload.outcome,
      });
      if (res.ok) {
        if (res.snapshot) {
          this.emitCloudSnapshot(res.snapshot);
        }
        return {
          ok: true,
          matchId: res.matchId || payload.matchId,
          outcome: res.outcome || payload.outcome,
          payoutCoins: res.payoutCoins ?? 0,
          newBalance: res.newBalance ?? this.getProfile().coins,
        };
      }
      return {
        ok: false,
        matchId: payload.matchId,
        outcome: payload.outcome,
        payoutCoins: 0,
        newBalance: this.getProfile().coins,
        error: res.error,
      };
    }

    // Local fallback (outside Telegram)
    const uid = this.uid();
    const user = this.db.users[uid];
    const payout =
      payload.outcome === 'win'
        ? payload.stakeCoins * 2
        : payload.outcome === 'draw'
          ? payload.stakeCoins
          : 0;
    if (payout > 0) {
      user.coins += payout;
      if (payload.outcome === 'win') {
        user.stats.total_coins_earned += Math.max(0, payout - payload.stakeCoins);
      }
      this.addTransaction({
        type: payload.outcome === 'win' ? 'stake_payout' : 'stake_refund',
        title:
          payload.outcome === 'win'
            ? `Выигрыш (${payload.gameId})`
            : `Возврат ставки (${payload.gameId})`,
        amount_coins: payout,
        game_id: payload.gameId,
      });
      this.saveDatabase();
    }
    return {
      ok: true,
      matchId: payload.matchId,
      outcome: payload.outcome,
      payoutCoins: payout,
      newBalance: user.coins,
    };
  }

  public resetAllData(): UserProfile {
    localStorage.removeItem(DB_STORAGE_KEY);
    this.db = createInitialDatabase(this.tgUser);
    this.saveDatabase();
    this.syncRuntimePreferences();
    return this.getProfile();
  }
}

export const apiService = new HubApiService();
