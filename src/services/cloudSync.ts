import {
  EquippedMap,
  GameRecord,
  InventoryItem,
  LeaderboardEntry,
  LeaderboardScope,
  TransactionRecord,
  UnlockedAchievement,
  UserProfile,
  UserSettings,
} from '../types';
import { getApiBase, HUB_ORIGIN } from '../config/hub';
import { getTelegramInitData } from './telegram';

export interface CloudHydrationSnapshot {
  profilePatch: Partial<UserProfile>;
  equipped: EquippedMap;
  daily: { current_day: number; last_claim_date: string | null };
  inventory: InventoryItem[];
  achievements: UnlockedAchievement[];
  transactions: TransactionRecord[];
  urlOverrides: Record<string, string>;
  customGames: GameRecord[];
}

export type CloudStatus =
  | 'connected'
  | 'not_configured'
  | 'local_browser'
  | 'unauthorized'
  | 'unavailable';

interface ApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

async function apiFetch<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: Record<string, unknown> } = {},
): Promise<ApiResult<T>> {
  const initData = getTelegramInitData();
  if (!initData) {
    return { ok: false, status: 0, error: 'missing_init_data' };
  }

  const base = getApiBase();
  const headers: Record<string, string> = {
    'X-Telegram-Init-Data': initData,
  };
  let bodyStr: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyStr = JSON.stringify(options.body);
  }

  try {
    const response = await fetch(`${base}${path}`, {
      method: options.method || 'GET',
      headers,
      body: bodyStr,
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, status: response.status, error: 'not_configured' };
    }

    const data = (await response.json()) as T & { error?: string };
    if (!response.ok) {
      return { ok: false, status: response.status, data, error: data.error || 'request_failed' };
    }

    return { ok: true, status: response.status, data };
  } catch {
    return { ok: false, status: 0, error: 'network_error' };
  }
}

export async function fetchCloudMe(): Promise<{
  status: CloudStatus;
  errorCode?: string;
  snapshot?: CloudHydrationSnapshot;
}> {
  if (!getTelegramInitData()) {
    return { status: 'local_browser' };
  }

  const res = await apiFetch<CloudHydrationSnapshot>('/api/me');
  if (res.ok && res.data) {
    return { status: 'connected', snapshot: res.data };
  }
  if (res.status === 401) {
    return { status: 'unauthorized' };
  }
  if (
    res.status === 404 ||
    res.status === 503 ||
    res.error === 'not_configured' ||
    res.error === 'db_not_configured' ||
    res.error === 'bot_token_not_configured'
  ) {
    return { status: 'not_configured', errorCode: res.error };
  }
  return { status: 'unavailable', errorCode: res.error };
}

export async function patchCloudSettings(patch: Partial<UserSettings>): Promise<void> {
  await apiFetch('/api/me/settings', { method: 'PATCH', body: patch as Record<string, unknown> });
}

export async function postCloudEquip(
  slot: 'hub_frame' | 'neighbor_skin',
  itemId: string | null,
): Promise<CloudHydrationSnapshot | null> {
  const res = await apiFetch<CloudHydrationSnapshot>('/api/me/equip', {
    method: 'POST',
    body: { slot, itemId },
  });
  return res.ok && res.data ? res.data : null;
}

export async function postCloudDailyClaim(): Promise<CloudHydrationSnapshot | null> {
  const res = await apiFetch<{ ok: boolean; snapshot?: CloudHydrationSnapshot }>('/api/me/daily-claim', {
    method: 'POST',
  });
  return res.ok && res.data?.snapshot ? res.data.snapshot : null;
}

export async function postCloudBuyCoins(itemId: string): Promise<CloudHydrationSnapshot | null> {
  const res = await apiFetch<{ ok: boolean; snapshot?: CloudHydrationSnapshot }>('/api/shop/buy', {
    method: 'POST',
    body: { itemId },
  });
  return res.ok && res.data?.snapshot ? res.data.snapshot : null;
}

export async function postCloudBuyStars(itemId: string): Promise<CloudHydrationSnapshot | null> {
  const res = await apiFetch<{ ok: boolean; snapshot?: CloudHydrationSnapshot }>('/api/shop/stars', {
    method: 'POST',
    body: { itemId },
  });
  return res.ok && res.data?.snapshot ? res.data.snapshot : null;
}

export async function postCloudStartSession(gameId: string): Promise<string | null> {
  const res = await apiFetch<{ ok: boolean; sessionToken?: string }>('/api/sessions/start', {
    method: 'POST',
    body: { gameId },
  });
  return res.ok && res.data?.sessionToken ? res.data.sessionToken : null;
}

export async function postCloudHeartbeat(sessionToken: string): Promise<void> {
  await apiFetch('/api/sessions/heartbeat', {
    method: 'POST',
    body: { sessionToken },
  });
}

export async function postCloudLeaveSession(sessionToken: string): Promise<void> {
  await apiFetch('/api/sessions/leave', {
    method: 'POST',
    body: { sessionToken },
  });
}

export async function postCloudFinishSession(payload: {
  sessionToken: string;
  score: number;
  result: 'win' | 'loss' | 'abort';
  durationSec: number;
  telemetry?: Record<string, unknown>;
}): Promise<CloudHydrationSnapshot | null> {
  const res = await apiFetch<{ accepted: boolean; snapshot?: CloudHydrationSnapshot }>(
    '/api/sessions/finish',
    {
      method: 'POST',
      body: payload as unknown as Record<string, unknown>,
    },
  );
  return res.ok && res.data?.snapshot ? res.data.snapshot : null;
}

export async function postCloudUnlockAchievement(
  achievementId: string,
  sourceGameId: string,
): Promise<CloudHydrationSnapshot | null> {
  const res = await apiFetch<{ unlocked: boolean; snapshot?: CloudHydrationSnapshot }>(
    '/api/achievements/unlock',
    {
      method: 'POST',
      body: { achievementId, sourceGameId },
    },
  );
  return res.ok && res.data?.snapshot ? res.data.snapshot : null;
}

export async function fetchCloudLeaderboard(scope: LeaderboardScope): Promise<LeaderboardEntry[]> {
  const res = await apiFetch<{ entries?: LeaderboardEntry[] }>(
    `/api/leaderboard?scope=${encodeURIComponent(scope)}`,
  );
  if (res.ok && Array.isArray(res.data?.entries)) {
    return res.data.entries;
  }
  return [];
}

export interface SharedCatalogResponse {
  customGames: GameRecord[];
  urlOverrides: Record<string, string>;
}

export async function fetchCloudGames(): Promise<SharedCatalogResponse | null> {
  const base = getApiBase();
  const candidates = base ? [`${base}/api/games`] : ['/api/games', `${HUB_ORIGIN}/api/games`];

  for (const endpoint of candidates) {
    try {
      const response = await fetch(endpoint, { method: 'GET' });
      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.includes('application/json')) {
        continue;
      }
      const data = (await response.json()) as Partial<SharedCatalogResponse>;
      if (!Array.isArray(data.customGames)) {
        continue;
      }
      return {
        customGames: data.customGames,
        urlOverrides: data.urlOverrides && typeof data.urlOverrides === 'object' ? data.urlOverrides : {},
      };
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export async function postCloudGameLink(
  game: Pick<GameRecord, 'game_id' | 'title' | 'description' | 'genre' | 'entry_url' | 'cover_image'>,
  isCustom: boolean,
): Promise<{ ok: boolean; error?: string; catalog?: SharedCatalogResponse }> {
  const res = await apiFetch<{
    ok: boolean;
    error?: string;
    customGames?: GameRecord[];
    urlOverrides?: Record<string, string>;
  }>('/api/game-links', {
    method: 'POST',
    body: {
      gameId: game.game_id,
      title: game.title,
      description: game.description,
      genre: game.genre,
      entryUrl: game.entry_url,
      coverUrl: game.cover_image || '',
      isCustom,
    },
  });
  if (res.ok && Array.isArray(res.data?.customGames)) {
    return {
      ok: true,
      catalog: {
        customGames: res.data.customGames,
        urlOverrides: res.data.urlOverrides || {},
      },
    };
  }
  return { ok: res.ok, error: res.error };
}

export async function deleteCloudGameLink(
  gameId: string,
): Promise<{ ok: boolean; error?: string; catalog?: SharedCatalogResponse }> {
  const res = await apiFetch<{
    ok: boolean;
    error?: string;
    customGames?: GameRecord[];
    urlOverrides?: Record<string, string>;
  }>(`/api/game-links/${encodeURIComponent(gameId)}`, {
    method: 'DELETE',
  });
  if (res.ok && Array.isArray(res.data?.customGames)) {
    return {
      ok: true,
      catalog: {
        customGames: res.data.customGames,
        urlOverrides: res.data.urlOverrides || {},
      },
    };
  }
  return { ok: res.ok, error: res.error };
}

export interface CloudGameSaveResponse {
  ok: boolean;
  gameId?: string;
  state: Record<string, unknown> | null;
  updatedAt: string | null;
  error?: string;
}

export async function fetchCloudGameSave(gameId: string): Promise<CloudGameSaveResponse> {
  const res = await apiFetch<{
    ok: boolean;
    gameId: string;
    state: Record<string, unknown> | null;
    updatedAt: string | null;
  }>(`/api/game-saves/${encodeURIComponent(gameId)}`, { method: 'GET' });
  if (res.ok && res.data) {
    const rawState = res.data.state;
    const validState =
      rawState && typeof rawState === 'object' && !Array.isArray(rawState) ? rawState : null;
    return {
      ok: true,
      gameId: res.data.gameId,
      state: validState,
      updatedAt: res.data.updatedAt || null,
    };
  }
  return { ok: false, state: null, updatedAt: null, error: res.error };
}

export async function putCloudGameSave(
  gameId: string,
  state: Record<string, unknown>,
): Promise<{ ok: boolean; updatedAt?: string; error?: string }> {
  const res = await apiFetch<{ ok: boolean; updatedAt?: string }>(
    `/api/game-saves/${encodeURIComponent(gameId)}`,
    {
      method: 'PUT',
      body: { state },
    },
  );
  if (res.ok) {
    return { ok: true, updatedAt: res.data?.updatedAt };
  }
  return { ok: false, error: res.error };
}

export interface CloudLockStakeResponse {
  ok: boolean;
  matchId?: string;
  stakeCoins?: number;
  potCoins?: number;
  newBalance?: number;
  snapshot?: CloudHydrationSnapshot;
  error?: string;
}

export async function postCloudLockStake(payload: {
  gameId: string;
  stakeCoins: number;
  mode: 'bot' | 'pvp';
  roomCode?: string;
}): Promise<CloudLockStakeResponse> {
  const res = await apiFetch<CloudLockStakeResponse>('/api/matches/lock-stake', {
    method: 'POST',
    body: payload as unknown as Record<string, unknown>,
  });
  if (res.ok && res.data?.matchId) {
    return { ...res.data, ok: true };
  }
  return { ok: false, error: res.data?.error || res.error || 'stake_lock_failed' };
}

export interface CloudSettleMatchResponse {
  ok: boolean;
  matchId?: string;
  outcome?: 'win' | 'loss' | 'draw';
  payoutCoins?: number;
  newBalance?: number;
  snapshot?: CloudHydrationSnapshot;
  error?: string;
}

export async function postCloudSettleMatch(payload: {
  matchId: string;
  outcome: 'win' | 'loss' | 'draw';
}): Promise<CloudSettleMatchResponse> {
  const res = await apiFetch<CloudSettleMatchResponse>('/api/matches/settle', {
    method: 'POST',
    body: payload as unknown as Record<string, unknown>,
  });
  if (res.ok && res.data?.matchId) {
    return { ...res.data, ok: true };
  }
  return { ok: false, error: res.data?.error || res.error || 'match_settle_failed' };
}
