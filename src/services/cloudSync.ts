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
import { getApiBase } from '../config/hub';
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
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: Record<string, unknown> } = {},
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
    return { status: 'not_configured' };
  }
  return { status: 'unavailable' };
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
  try {
    const response = await fetch(`${base}/api/games`, { method: 'GET' });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !contentType.includes('application/json')) {
      return null;
    }
    const data = (await response.json()) as Partial<SharedCatalogResponse>;
    if (!Array.isArray(data.customGames)) {
      return null;
    }
    return {
      customGames: data.customGames,
      urlOverrides: data.urlOverrides && typeof data.urlOverrides === 'object' ? data.urlOverrides : {},
    };
  } catch {
    return null;
  }
}

export async function postCloudGameLink(
  game: Pick<GameRecord, 'game_id' | 'title' | 'description' | 'genre' | 'entry_url'>,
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
